// @jsxRuntime automatic
'use client';
import { NETWORK_ERROR } from '../../app/painel/use-contacts.js';
import type { AlertState, Prefs } from './alerts.js';
import { useAlerts } from './alerts-provider.js';
import { LeadLine } from './lead-line.js';

// The classes and texts of the Fastify alert (`src/views/alerts.ts`), so app.css styles both.

interface ControlsProps {
  state: AlertState;
  onEnable?: () => void;
  onChoose?: (name: keyof Prefs, on: boolean) => void;
}

/** Activation and the two switches of this browser; nothing shows until the browser's choices were read. */
export function AlertControls({ state, onEnable, onChoose }: ControlsProps) {
  const { ready, prefs } = state;
  return (
    <div className="alert-controls" data-alert-controls="">
      <button className="btn btn-secondary btn-small" type="button" data-alert-enable="" hidden={!ready || !!prefs} onClick={onEnable}>
        Ativar alertas
      </button>
      <label className="check" data-alert-pref="" hidden={!prefs}>
        <input type="checkbox" data-alert-sound="" checked={!!prefs?.sound} onChange={(e) => onChoose?.('sound', e.target.checked)} /> Som
      </label>
      <label className="check" data-alert-pref="" hidden={!prefs}>
        <input type="checkbox" data-alert-notify="" checked={!!prefs?.notify} onChange={(e) => onChoose?.('notify', e.target.checked)} /> Notificação no Windows
      </label>
      <p className="small" data-alert-blocked="" role="status" hidden={!state.notifyBlocked}>
        Notificações bloqueadas neste navegador. Libere nas permissões do site para receber no Windows.
      </p>
    </div>
  );
}

/** Inside of the "Sem resposta" container: the stale-list warning and the overdue leads, never any message. */
export function WaitingList({ state, onDismiss }: { state: AlertState; onDismiss?: (contactId: number, ate: number) => void }) {
  const { leads, connected, dismissing, failed } = state;
  return (
    <>
      {!connected && (
        <p className="flash flash-erro" role="alert">
          WhatsApp desconectado: a lista de leads sem resposta pode estar desatualizada.
        </p>
      )}
      {leads.length > 0 && (
        <section className="card waiting" aria-labelledby="waiting-title">
          <h2 className="section-title" id="waiting-title">
            Sem resposta <span className="count">{leads.length}</span>
          </h2>
          {failed !== null && (
            <p className="flash flash-erro" role="alert">
              {NETWORK_ERROR}
            </p>
          )}
          <ul className="waiting-list">
            {leads.map((l) => (
              <li key={l.contactId}>
                <LeadLine quem={l.quem} telefone={l.telefone} whatsapp={l.whatsapp} espera={`espera há ${l.espera}`} />
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    onDismiss?.(l.contactId, l.ate);
                  }}
                >
                  <button className="btn btn-secondary btn-small" type="submit" disabled={dismissing.includes(l.contactId)}>
                    {dismissing.includes(l.contactId) ? 'Salvando…' : 'Não precisa responder'}
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** The controls and the block of the contacts screen; nothing of them for a store without the alert. */
export function AlertsBlock() {
  const alerts = useAlerts();
  if (!alerts) return null;
  const { state, core } = alerts;
  return (
    <>
      <AlertControls state={state} onEnable={() => void core()?.activate()} onChoose={(name, on) => void core()?.choose(name, on)} />
      <div id="sem-resposta">
        <WaitingList state={state} onDismiss={(id, ate) => void core()?.dismiss(id, ate)} />
      </div>
    </>
  );
}
