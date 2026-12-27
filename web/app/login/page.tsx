import { AuthForm } from '../../lib/auth/auth-form.js';
import { AuthScreen } from '../../lib/auth/auth-screen.js';

export const metadata = { title: 'Entrar · TraceLead' };
export const viewport = { themeColor: '#15803d' };

/** Who has a session never gets here: the proxy sends them to their area. */
export default function LoginPage() {
  return (
    <AuthScreen>
      <AuthForm action="/login" title="Entrar" button="Entrar">
        <label>
          Usuário
          <input name="username" autoComplete="username" autoCapitalize="none" required autoFocus />
        </label>
        <label>
          Senha
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
      </AuthForm>
    </AuthScreen>
  );
}
