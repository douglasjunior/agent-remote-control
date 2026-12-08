import { act, render, screen } from '@testing-library/react';

import { ENGLISH_STATUS_LABELS } from '../../artifacts/artifact-labels.js';
import { initializeI18n } from '../../i18n/i18n.js';

import { ProjectChip } from './artifact-indicators.js';
import { ArtifactStatusBadge } from './artifact-status-badge.js';
import { ArtifactTypeIcon } from './artifact-type-icon.js';


describe('artifact labels in other languages', () => {
  it('should name statuses and types in Brazilian Portuguese', () => {
    act(() => void initializeI18n('pt'));
    render(<ArtifactStatusBadge status="in_progress" />);
    render(<ArtifactTypeIcon type="task" />);
    expect(screen.getByText('Em andamento')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Tarefa' })).toBeInTheDocument();
  });

  it('should name statuses and project chips in Spanish', () => {
    act(() => void initializeI18n('es'));
    render(<ArtifactStatusBadge status="in_testing" />);
    render(<ProjectChip projectNames={['api', 'web']} />);
    expect(screen.getByText('En pruebas')).toBeInTheDocument();
    expect(screen.getByLabelText('Proyectos api, web')).toBeInTheDocument();
  });

  it('should keep the English status names for the text sent to agents', () => {
    act(() => void initializeI18n('pt'));
    expect(ENGLISH_STATUS_LABELS.in_progress).toBe('In progress');
  });
});
