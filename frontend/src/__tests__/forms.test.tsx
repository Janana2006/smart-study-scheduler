import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ExamForm } from '../components/ExamForm';
import { LessonForm } from '../components/LessonForm';

describe('Exam form', () => {
  it('validates required fields and the date rules', () => {
    const onSubmit = vi.fn();
    render(<ExamForm submitLabel="Create exam" onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create exam' }));
    expect(screen.getByText('Exam name is required')).toBeInTheDocument();
    expect(screen.getByText('Subject is required')).toBeInTheDocument();
    expect(screen.getByText('Exam date is required')).toBeInTheDocument();
    expect(screen.getByText('Daily study hours must be greater than 0')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Exam date'), { target: { value: '2000-01-01' } });
    fireEvent.change(screen.getByLabelText(/Final revision days/), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create exam' }));
    expect(screen.getByText('Exam date must be in the future')).toBeInTheDocument();
    expect(screen.getByText('Final revision days must be between 1 and 5')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits parsed values when valid', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ExamForm submitLabel="Create exam" onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('Exam name'), { target: { value: 'Maths' } });
    fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Maths' } });
    fireEvent.change(screen.getByLabelText('Exam date'), { target: { value: '2099-12-31' } });
    fireEvent.change(screen.getByLabelText('Study start date'), { target: { value: '2099-01-01' } });
    fireEvent.change(screen.getByLabelText('Max study hours per day'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create exam' }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ name: 'Maths', exam_date: '2099-12-31', daily_max_study_hours: 3, final_revision_days: 3 });
  });
});

describe('Lesson form', () => {
  it('validates title and minimum minutes', () => {
    const onSubmit = vi.fn();
    render(<LessonForm submitLabel="Add lesson" onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/Estimated minutes/), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add lesson' }));
    expect(screen.getByText('Title is required')).toBeInTheDocument();
    expect(screen.getByText('Estimated minutes must be at least 15')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
