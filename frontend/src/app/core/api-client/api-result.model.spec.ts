import { parseApiEnvelope } from './api-result.model';

describe('parseApiEnvelope', () => {
  it('maps successful envelope cleanly', () => {
    const res = parseApiEnvelope({ isSuccess: true, data: { id: 1 }, message: 'OK' });
    expect(res.success).toBe(true);
    expect(res.data).toEqual({ id: 1 });
    expect(res.message).toBe('OK');
  });

  it('handles empty or null envelope safely', () => {
    const res = parseApiEnvelope(null);
    expect(res.success).toBe(false);
    expect(res.errorCode).toBe('EmptyResponse');
  });
});
