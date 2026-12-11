interface SpeechResult {
  readonly isFinal: boolean;
  readonly 0: { transcript: string };
}
export interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<SpeechResult>; resultIndex: number }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export function recognitionEngine(): (new () => Recognizer) | undefined {
  const runtime = window as Window & {
    SpeechRecognition?: new () => Recognizer;
    webkitSpeechRecognition?: new () => Recognizer;
  };
  return runtime.SpeechRecognition ?? runtime.webkitSpeechRecognition;
}

export function speak(text: string, language: string, slow = false) {
  if (!('speechSynthesis' in window)) return false;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language;
  const voices = speechSynthesis.getVoices();
  utterance.voice =
    voices.find((voice) => voice.lang.toLowerCase() === language.toLowerCase()) ??
    voices.find((voice) =>
      voice.lang.toLowerCase().startsWith(language.split('-')[0].toLowerCase()),
    ) ??
    null;
  utterance.rate = slow ? 0.7 : 1;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
  return true;
}
