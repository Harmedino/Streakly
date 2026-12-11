import express, { Router } from 'express';
import mongoose, { Schema } from 'mongoose';
import { z } from 'zod';
import { AuthRequest, protect } from '../middleware/auth';
import { ApiError } from '../middleware/errors';

const Recording = mongoose.model(
  'VoiceRecording',
  new Schema(
    {
      owner: { type: Schema.Types.ObjectId, required: true, index: true },
      audio: { type: Buffer, required: true },
      contentType: { type: String, required: true },
      originalTranscript: { type: String, default: '' },
    },
    { timestamps: true },
  ),
);

export const audioMime = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg', 'audio/wav'];
const metadata = (row: { id: string; createdAt: Date; originalTranscript: string }) => ({
  id: row.id,
  createdAt: row.createdAt,
  originalTranscript: row.originalTranscript,
});
async function owned(req: AuthRequest, withAudio = false) {
  if (!mongoose.isObjectIdOrHexString(req.params.id))
    throw new ApiError(404, 'VOICE', 'Recording not found.');
  const row = await Recording.findOne({ _id: req.params.id, owner: req.owner }).select(
    withAudio ? '' : '-audio',
  );
  if (!row) throw new ApiError(404, 'VOICE', 'Recording not found.');
  return row;
}

export const voice = Router();
voice.use(protect);
voice.get('/', async (req: AuthRequest, res) => {
  const rows = await Recording.find({ owner: req.owner })
    .select('-audio')
    .sort({ createdAt: -1 })
    .limit(50);
  res.json({ ok: true, data: rows.map(metadata) });
});
voice.post('/', express.raw({ type: audioMime, limit: '5mb' }), async (req: AuthRequest, res) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length)
    throw new ApiError(422, 'VOICE', 'Upload a non-empty supported audio recording.');
  if ((await Recording.countDocuments({ owner: req.owner })) >= 25)
    throw new ApiError(
      422,
      'VOICE_LIMIT',
      'Delete a saved recording before adding another. The limit is 25 recordings.',
    );
  const contentType = req.get('Content-Type')!.split(';')[0];
  const row = await Recording.create({ owner: req.owner, audio: req.body, contentType });
  res.status(201).json({ ok: true, data: metadata(row) });
});
voice.get('/:id/audio', async (req: AuthRequest, res) => {
  const row = await owned(req, true);
  res.setHeader('Content-Type', row.contentType);
  res.send(row.audio);
});
voice.patch('/:id', async (req: AuthRequest, res) => {
  const { originalTranscript } = z
    .object({ originalTranscript: z.string().max(5000) })
    .strict()
    .parse(req.body);
  const row = await owned(req);
  if (row.originalTranscript)
    throw new ApiError(409, 'VOICE', 'The original transcript was already saved.');
  const saved = await Recording.findOneAndUpdate(
    { _id: row._id, owner: req.owner, originalTranscript: '' },
    { $set: { originalTranscript } },
    { returnDocument: 'after' },
  );
  if (!saved) throw new ApiError(409, 'VOICE', 'The recording changed while saving.');
  res.json({ ok: true, data: metadata(saved) });
});
voice.delete('/:id', async (req: AuthRequest, res) => {
  const row = await owned(req);
  await Recording.deleteOne({ _id: row._id, owner: req.owner });
  res.json({ ok: true, data: null });
});
