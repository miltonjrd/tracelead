import { cookies } from 'next/headers.js';
import { redirect } from 'next/navigation.js';
import { resolveSession, SESSION_COOKIE } from '../../../src/services/auth.js';
import { AuthForm } from '../../lib/auth/auth-form.js';
import { AuthScreen } from '../../lib/auth/auth-screen.js';
import { db } from '../../lib/db.js';

export const metadata = { title: 'Trocar senha · TraceLead' };
export const viewport = { themeColor: '#15803d' };

export default async function PasswordPage() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = token ? ((await resolveSession(db(), token))?.user ?? null) : null;
  if (!user) redirect('/login');
  const first = user.mustChangePassword;
  return (
    <AuthScreen>
      <AuthForm
        action="/senha"
        title={first ? 'Crie sua senha' : 'Trocar senha'}
        intro={first && <p className="muted">Este é seu primeiro acesso. Troque a senha recebida por uma só sua.</p>}
        button="Salvar senha"
        after={
          !first && (
            <a className="btn btn-secondary" href={user.role === 'admin' ? '/admin' : '/painel'}>
              Cancelar
            </a>
          )
        }
      >
        <label>
          Senha atual
          <input name="current" type="password" autoComplete="current-password" required autoFocus />
        </label>
        <label>
          Nova senha (mínimo 8 caracteres)
          <input name="next" type="password" autoComplete="new-password" minLength={8} required />
        </label>
        <label>
          Repita a nova senha
          <input name="confirm" type="password" autoComplete="new-password" minLength={8} required />
        </label>
      </AuthForm>
    </AuthScreen>
  );
}
