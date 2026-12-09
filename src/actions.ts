import { useState } from 'react';
import { ApiError, messageOf } from './api';

export type Refresh = () => Promise<void>;

export function useAction(refresh?: Refresh) {
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function run(key: string, operation: () => Promise<unknown>, success = '') {
    setBusy(key);
    setMessage('');
    setError('');
    try {
      await operation();
      if (refresh) await refresh();
      setMessage(success);
      return true;
    } catch (issue) {
      if (issue instanceof ApiError && issue.status === 401) window.dispatchEvent(new Event('app-gym-session-expired'));
      setError(messageOf(issue));
      return false;
    } finally { setBusy(''); }
  }

  return { busy, message, error, run, setError, setMessage };
}
