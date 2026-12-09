import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ProjectForm } from '../components/ProjectForm';
import { ProjectTaskForm } from '../components/ProjectTaskForm';

describe('Project form', () => {
  it('validates required fields and the date / number rules', () => {
    const onSubmit = vi.fn();
    render(<ProjectForm submitLabel="Create project" onSubmit={onSubmit} />);

    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect(screen.getByText('Project name is required')).toBeInTheDocument();
    expect(screen.getByText('Deadline is required')).toBeInTheDocument();
    expect(screen.getByText('Daily target hours must be greater than 0')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2000-01-01' } });
    fireEvent.change(screen.getByLabelText(/Final review days/), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect(screen.getByText('Deadline must be in the future')).toBeInTheDocument();
    expect(screen.getByText('Final review days must be between 1 and 3')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('requires the start date to be before the deadline', () => {
    render(<ProjectForm submitLabel="Create project" onSubmit={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'Thesis' } });
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2099-06-01' } });
    fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2099-05-01' } });
    fireEvent.change(screen.getByLabelText('Daily target hours'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    expect(screen.getByText('Start date must be before the deadline')).toBeInTheDocument();
  });

  it('submits parsed values when valid', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<ProjectForm submitLabel="Create project" onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: 'ML Thesis' } });
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2099-01-01' } });
    fireEvent.change(screen.getByLabelText('Deadline'), { target: { value: '2099-06-01' } });
    fireEvent.change(screen.getByLabelText('Daily target hours'), { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));
    await vi.waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: 'ML Thesis', deadline: '2099-06-01', daily_target_hours: 3, final_review_days: 2, project_type: 'Dissertation', priority: 'Medium',
    });
  });
});

describe('Task form', () => {
  it('validates title, minimum minutes and due date against the deadline', () => {
    const onSubmit = vi.fn();
    render(<ProjectTaskForm submitLabel="Add task" maxDate="2099-03-01" onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText(/Estimated minutes/), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText(/Due date/), { target: { value: '2099-04-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    expect(screen.getByText('Title is required')).toBeInTheDocument();
    expect(screen.getByText('Estimated minutes must be at least 15')).toBeInTheDocument();
    expect(screen.getByText('Due date cannot be after the project deadline')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
