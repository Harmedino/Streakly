import { coverImage } from '../../../../core/utils/covers';
import { DecimalPipe } from '@angular/common';
import { Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Goal } from '../../../../core/models/life';
import { dayDistance } from '../../../../core/utils/dates';
import { GOAL_PERIODS, goalPercent, goalTracking } from '../../../../core/utils/workflows';
import { Progress } from '../../../../shared/components/progress/progress.component';
@Component({
  selector: 'app-goal-card',
  imports: [DecimalPipe, RouterLink, Progress],
  templateUrl: './goal-card.component.html',
  styleUrl: './goal-card.component.scss',
})
export class GoalCard {
  coverImage = coverImage;
  goal = input.required<Goal>();
  today = input.required<string>();
  complete = output<Goal>();
  update = output<Goal>();
  percent = goalPercent;
  tracking = goalTracking;
  period() {
    return GOAL_PERIODS.find((period) => period.value === this.goal().period)?.label;
  }
  remaining() {
    return this.goal().deadline ? dayDistance(this.today(), this.goal().deadline) : null;
  }
  milestonesDone() {
    return this.goal().milestones.filter((milestone) => milestone.done).length;
  }
  icon() {
    const icons: Record<string, string> = {
      finance: '◆',
      career: '↗',
      learning: '✦',
      health: '♥',
      personal: '⚑',
    };
    return icons[this.goal().category.toLowerCase()] ?? '◎';
  }
}
