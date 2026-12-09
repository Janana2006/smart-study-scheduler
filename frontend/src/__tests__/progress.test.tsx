import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ProgressCard } from '../components/ProgressCard';
import { makeProgress } from '../test/utils';

describe('ProgressCard', () => {
  it('renders the values calculated by the API', () => {
    render(
      <ProgressCard
        progress={makeProgress({
          actual_progress: 33.3, expected_progress: 50, progress_difference: -16.7, progress_status: 'Behind',
          total_lessons: 3, completed_lessons: 1, days_remaining: 9, completed_minutes: 120, remaining_minutes: 240,
        })}
      />,
    );
    expect(screen.getByTestId('actual-progress')).toHaveTextContent('33.3%');
    expect(screen.getByTestId('expected-progress')).toHaveTextContent('50.0%');
    expect(screen.getByTestId('progress-difference')).toHaveTextContent('-16.7%');
    expect(screen.getByText('Behind')).toBeInTheDocument();
    expect(screen.getByText('1/3')).toBeInTheDocument();
    expect(screen.getByText('2h')).toBeInTheDocument();
    expect(screen.getByText('4h')).toBeInTheDocument();
  });

  it('prompts for lessons instead of inventing a status when there are none', () => {
    render(<ProgressCard progress={makeProgress()} />);
    expect(screen.getByText('No lessons yet')).toBeInTheDocument();
    expect(screen.getByText(/Add lessons to start tracking/)).toBeInTheDocument();
  });
});
