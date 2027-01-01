import { useState } from 'preact/hooks';
import { signIn, signedOutNote, useWithoutAccount } from '../core/sync';
import { Field } from '../core/ui';

export const SignIn = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try { await signIn(email.trim(), password); } catch (x: any) { setError(navigator.onLine ? x.message : 'You are offline. Connect to the internet to sign in.'); }
    setBusy(false);
  };
  return (
    <main class="sign-in">
      <form onSubmit={submit}>
        <h1>Life</h1>
        {signedOutNote.value && <p class="notice">{signedOutNote.value}</p>}
        <Field label="Email"><input type="email" name="email" autocomplete="username" required value={email} onInput={e => setEmail(e.currentTarget.value)} /></Field>
        <Field label="Password"><input type="password" name="password" autocomplete="current-password" required value={password} onInput={e => setPassword(e.currentTarget.value)} /></Field>
        {error && <p class="error" role="alert">{error}</p>}
        <button class="btn primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <button type="button" class="link" onClick={() => void useWithoutAccount()}>Use on this device only, without signing in</button>
      </form>
    </main>
  );
};
