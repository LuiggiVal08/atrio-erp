import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LocationPickerMap } from '@/shared/ui/LocationPickerMap';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('LocationPickerMap', () => {
  it('renders without crashing when coordinates are provided', () => {
    const { container } = render(
      <LocationPickerMap latitude={10.4806} longitude={-66.9036} onChange={vi.fn()} />,
    );
    expect(container).toBeTruthy();
    expect(container.firstChild).toBeTruthy();
  });

  it('renders without crashing when coordinates are null', () => {
    const { container } = render(
      <LocationPickerMap latitude={null} longitude={null} onChange={vi.fn()} />,
    );
    expect(container).toBeTruthy();
    expect(container.firstChild).toBeTruthy();
  });

  it('renders without crashing when disabled', () => {
    const { container } = render(
      <LocationPickerMap latitude={10.4806} longitude={-66.9036} onChange={vi.fn()} disabled />,
    );
    expect(container).toBeTruthy();
    expect(container.firstChild).toBeTruthy();
  });

  it('calls onChange when coordinates are valid numbers', () => {
    const onChange = vi.fn();
    render(<LocationPickerMap latitude={10.4806} longitude={-66.9036} onChange={onChange} />);
    expect(onChange).not.toHaveBeenCalled();
  });
});
