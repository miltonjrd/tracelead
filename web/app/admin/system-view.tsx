// @jsxRuntime automatic
'use client';
import { useState, type FormEvent } from 'react';
import type { RunDto, SystemDto, WhatsAppCardDto } from '../../../src/services/adminSystemView.js';
import type { StoresDto } from '../../../src/services/adminView.js';
import { Flash } from './flash.js';
import { useActions } from './use-actions.js';

/** What was typed and is not saved, by field name; a field not here shows what the server sent. */
type Typed = Record<string, string | boolean | undefined>;

/** What was sent now shows what the server kept; what was changed while the answer was on its way is still not saved. */
const without = (sent: Typed) => (now: Typed): Typed => Object.fromEntries(Object.entries(now).filter(([name, value]) => sent[name] !== value));

const yesNo = (ok: boolean) => (ok ? <span className="badge badge-ok">configurado</span> : <span className="badge badge-error">faltando</span>);

function Runs({ runs }: { runs: RunDto[] }) {
  if (!runs.length) return <p className="empty">Nunca rodou.</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Quando</th>
            <th>Status</th>
            <th>Detalhe</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r, i) => (
            <tr key={i}>
              <td>{r.quando}</td>
              <td>
                <span className={`badge ${r.status === 'ok' ? 'badge-ok' : r.status === 'erro' ? 'badge-error' : ''}`}>{r.status}</span>
              </td>
              <td className="small">{r.detalhe}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WhatsAppCard({ w, busy, disconnect }: { w: WhatsAppCardDto; busy: boolean; disconnect: () => void }) {
  if (w.modo === 'cloud') {
    return (
      <section className="card">
        <h3>WhatsApp (Cloud API)</h3>
        <dl className="facts">
          <div>
            <dt>URL de callback do webhook</dt>
            <dd>
              <code>{w.callbackUrl}</code>
            </dd>
          </div>
          <div>
            <dt>Verify token (META_VERIFY_TOKEN)</dt>
            <dd>{yesNo(w.verifyToken)}</dd>
          </div>
          <div>
            <dt>App secret (META_APP_SECRET)</dt>
            <dd>{yesNo(w.appSecret)}</dd>
          </div>
          <div>
            <dt>Phone number ID deste cliente</dt>
            <dd>{w.phoneNumberId ? <code>{w.phoneNumberId}</code> : yesNo(false)}</dd>
          </div>
        </dl>
        <p className="small muted">
          No app da Meta, assine o campo <code>messages</code> do webhook.
        </p>
      </section>
    );
  }
  return (
    <section className="card">
      <div className="contact-head">
        <h3>WhatsApp (Baileys)</h3>
        {w.podeDesconectar && (
          <button className="btn btn-secondary btn-small" type="button" disabled={busy} onClick={disconnect}>
            Desconectar
          </button>
        )}
      </div>
      {w.saude.length > 0 && (
        <div className="flash flash-erro" role="alert">
          <strong>Confira a conexão.</strong> O WhatsApp aparece como conectado, mas pode ter parado de receber.
          <ul>
            {w.saude.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          Se alguém já mandou mensagem e ela não apareceu, desconecte e conecte de novo escaneando o QR code.
        </div>
      )}
      <dl className="facts">
        <div>
          <dt>Conexão</dt>
          <dd>
            <span className={`badge badge-${w.tom}`}>{w.rotulo}</span>
            {w.telefone && ` ${w.telefone}`}
            {w.detalhe && ` ${w.detalhe}`}
          </dd>
        </div>
      </dl>
      <p className="small muted">
        A loja conecta pelo QR code em <code>/painel/whatsapp</code>.
      </p>
    </section>
  );
}

export function SystemView({ data, update, reread, stores }: { data: SystemDto; update: (next: SystemDto) => void; reread: () => void; stores: (lojas: StoresDto['lojas']) => void }) {
  // One per form, so that what a write brings never touches what is typed in the others.
  const [ads, setAds] = useState<Typed>({});
  const [analysis, setAnalysis] = useState<Typed>({});
  const { busy, message, run } = useActions(reread);
  const { whatsapp, gasto, googleAds: g, conversas: c } = data;

  /** True when it was saved. A job that ran and failed also answers with the screen as it is now. */
  async function act(key: string, path: string, body: object = {}): Promise<boolean> {
    const reply = await run(key, `lojas/${data.loja.id}/sistema/${path}`, body);
    if (reply?.status !== 200) return false;
    update(reply.body);
    return true;
  }

  /** The answer carries the list of stores, also when the worker failed after the change was stored. */
  async function toggle() {
    const reply = await run('ativa', `lojas/${data.loja.id}/${data.ativa ? 'desativar' : 'ativar'}`, {});
    if (!reply?.body.lojas) return;
    stores(reply.body.lojas);
    reread();
  }

  const text = (typed: Typed, set: typeof setAds, name: string, saved: string) => ({
    name,
    value: (typed[name] as string | undefined) ?? saved,
    onChange: (e: { target: { value: string } }) => {
      const value = e.target.value;
      set((now) => ({ ...now, [name]: value }));
    },
  });
  const check = (name: string, saved: boolean) => ({
    name,
    type: 'checkbox',
    value: '1',
    checked: (analysis[name] as boolean | undefined) ?? saved,
    onChange: (e: { target: { checked: boolean } }) => {
      const checked = e.target.checked;
      setAnalysis((now) => ({ ...now, [name]: checked }));
    },
  });
  const adField = (name: string, saved = '') => text(ads, setAds, name, saved);
  const mode = (analysis.modo as string | undefined) ?? c.modo;

  /** The fields a form would send: an unchecked box and a disabled choice are left out. */
  const fieldsOf = (e: FormEvent) => Object.fromEntries(new FormData(e.currentTarget as HTMLFormElement));

  async function saveAds(e: FormEvent) {
    e.preventDefault();
    const clear = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === '1';
    const fields = fieldsOf(e);
    const sent = ads;
    if (await act(clear ? 'ads limpar' : 'ads salvar', 'google-ads', clear ? { limpar: '1' } : fields)) setAds(without(sent));
  }

  async function saveAnalysis(e: FormEvent) {
    e.preventDefault();
    const sent = analysis;
    if (await act('conversas', 'conversas', fieldsOf(e))) setAnalysis(without(sent));
  }

  return (
    <>
      <div className="page-head">
        <h1>Sistema</h1>
      </div>
      <Flash message={message} />
      <section className="card">
        <h3>Instalação no site</h3>
        <p className="small">
          Cole antes do <code>&lt;/body&gt;</code> em todas as páginas. O script detecta sozinho os links de WhatsApp (wa.me e api.whatsapp.com). Para mudar a mensagem padrão, adicione{' '}
          <code>data-message=&quot;...&quot;</code>.
        </p>
        <pre className="code">{data.snippet}</pre>
      </section>

      <WhatsAppCard w={whatsapp} busy={busy.has('desconectar')} disconnect={() => void act('desconectar', 'whatsapp/desconectar')} />

      <section className="card">
        <div className="contact-head">
          <h3>Gasto do Google Ads</h3>
          <button className="btn btn-secondary btn-small" type="button" disabled={!gasto.podeSincronizar || busy.has('gasto')} onClick={() => void act('gasto', 'gasto')}>
            Sincronizar agora
          </button>
        </div>
        <dl className="facts">
          <div>
            <dt>Credenciais da API</dt>
            <dd>{yesNo(gasto.credenciais)}</dd>
          </div>
          <div>
            <dt>Customer ID deste cliente</dt>
            <dd>{gasto.customerId ? <code>{gasto.customerId}</code> : yesNo(false)}</dd>
          </div>
        </dl>
        <p className="small muted">Roda todo dia às 6h e relê os últimos 7 dias.</p>
        <Runs runs={gasto.execucoes} />
      </section>

      <section className="card">
        <h3>Configuração do Google Ads deste cliente</h3>
        <p className="small muted">
          Tudo o que ficar em branco usa o padrão do servidor (variáveis <code>GOOGLE_ADS_*</code> e <code>CONVERSION_NAME_*</code> do <code>.env</code>). Preencha só o que for diferente para este
          cliente.
        </p>
        <form className="sale-edit" onSubmit={(e) => void saveAds(e)}>
          <div className="grid-form grid-form-fit grid-form-hints">
            <label>
              ID da conta do cliente (Customer ID)
              <input {...adField('customerId', g.campos.customerId)} inputMode="numeric" placeholder="123-456-7890" />
            </label>
            <label>
              ID da conta administradora (MCC)
              <input {...adField('loginCustomerId', g.campos.loginCustomerId)} inputMode="numeric" placeholder={g.dicas.loginCustomerId} />
            </label>
            <label>
              Developer token
              <input {...adField('developerToken')} type="password" autoComplete="off" placeholder={g.dicas.developerToken} />
            </label>
            <label>
              OAuth client ID
              <input {...adField('clientId', g.campos.clientId)} autoComplete="off" placeholder={g.dicas.clientId} />
            </label>
            <label>
              OAuth client secret
              <input {...adField('clientSecret')} type="password" autoComplete="off" placeholder={g.dicas.clientSecret} />
            </label>
            <label>
              Refresh token
              <input {...adField('refreshToken')} type="password" autoComplete="off" placeholder={g.dicas.refreshToken} />
            </label>
            <label>
              Conversão de lead
              <input {...adField('conversionNameLead', g.campos.conversionNameLead)} placeholder={g.dicas.conversionNameLead} />
            </label>
            <label>
              Conversão de venda
              <input {...adField('conversionNameVenda', g.campos.conversionNameVenda)} placeholder={g.dicas.conversionNameVenda} />
            </label>
          </div>
          <p className="small muted">
            Os campos secretos nunca são exibidos de volta. Para gerar o refresh token deste cliente: <code>{g.comandoToken}</code>.
          </p>
          <div className="row">
            <button className="btn btn-primary" type="submit" disabled={busy.has('ads salvar')}>
              Salvar
            </button>
            <button className="btn btn-secondary" type="submit" name="limpar" value="1" formNoValidate disabled={busy.has('ads limpar')}>
              Voltar ao padrão do servidor
            </button>
          </div>
        </form>
      </section>

      <section className="card" id="conversas">
        <h3>Análise de conversas</h3>
        <p className="small muted">Escolha quanto do atendimento desta loja é registrado. Mudar o modo vale só para as mensagens seguintes.</p>
        {c.semChave && (
          <p className="flash flash-erro" role="alert">
            {c.semChave}
          </p>
        )}
        <form className="sale-edit" onSubmit={(e) => void saveAnalysis(e)}>
          <fieldset className="stack">
            <legend className="small">Modo</legend>
            {c.modos.map((m) => (
              <label className="radio" key={m.valor}>
                <input type="radio" name="modo" value={m.valor} checked={m.valor === mode} disabled={m.desabilitado} onChange={() => setAnalysis((now) => ({ ...now, modo: m.valor }))} />{' '}
                <strong>{m.nome}</strong> <span className="small muted">{m.dica}</span>
              </label>
            ))}
          </fieldset>
          {c.emConteudo ? (
            <>
              <p className="small">
                Guardar conversas autorizado por <strong>{c.autorizadoPor}</strong>
                {c.autorizadoEm && ` em ${c.autorizadoEm}`}.
              </p>
              <label className="check" key="apagar">
                <input {...check('apagar', false)} /> Estou ciente: ao sair de “Conteúdo”, o texto e os áudios guardados desta loja são apagados. Horários e fichas ficam.
              </label>
            </>
          ) : (
            <label className="check" key="aceite">
              <input {...check('aceite', false)} /> A loja autorizou guardar as conversas (necessário para “Conteúdo”).
            </label>
          )}

          <h4 className="section-title">Horário comercial</h4>
          <p className="small muted">Usado em Atendimento para separar o que começou dentro e fora do horário, inclusive nas conversas já registradas.</p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Dia</th>
                  <th>Início</th>
                  <th>Fim</th>
                  <th>Fechado</th>
                </tr>
              </thead>
              <tbody>
                {c.horario.map((d) => (
                  <tr key={d.dia}>
                    <td>{d.nome}</td>
                    <td>
                      <input type="time" {...text(analysis, setAnalysis, `inicio_${d.dia}`, d.inicio)} aria-label={`Início de ${d.nome}`} />
                    </td>
                    <td>
                      <input type="time" {...text(analysis, setAnalysis, `fim_${d.dia}`, d.fim)} aria-label={`Fim de ${d.nome}`} />
                    </td>
                    <td>
                      <input {...check(`fechado_${d.dia}`, d.fechado)} aria-label={`${d.nome} fechado`} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 className="section-title">Alerta de lead sem resposta</h4>
          {c.semAlerta.map((line) => (
            <p className="small" key={line}>
              {line}
            </p>
          ))}
          <label>
            Prazo do alerta (minutos do horário comercial)
            <input type="number" {...text(analysis, setAnalysis, 'prazo', String(c.prazo))} min="5" max="480" step="1" inputMode="numeric" required />
          </label>
          <div className="row">
            <button className="btn btn-primary" type="submit" disabled={busy.has('conversas')}>
              Salvar
            </button>
          </div>
        </form>

        <dl className="facts">
          <div>
            <dt>Última mensagem registrada</dt>
            <dd>{c.ultimaMensagem}</dd>
          </div>
          <div>
            <dt>Áudios indisponíveis nos últimos 7 dias</dt>
            <dd>{c.audiosIndisponiveis}</dd>
          </div>
        </dl>
        <h4 className="section-title">Retenção</h4>
        <p className="small muted">Roda todo dia às 4h: apaga o texto e os áudios de conversas sem mensagem há 60 dias. Horários, tipos e fichas continuam.</p>
        <Runs runs={c.retencao} />
      </section>

      <section className="card">
        <div className="contact-head">
          <h3>Backup do banco</h3>
          <button className="btn btn-secondary btn-small" type="button" disabled={busy.has('backup')} onClick={() => void act('backup', 'backup')}>
            Fazer backup agora
          </button>
        </div>
        <p className="small muted">Roda todo dia às 3h.</p>
        <Runs runs={data.backups} />
      </section>

      <section className="card">
        <div className="contact-head">
          <h3>Cliente {!data.ativa && <span className="badge badge-warn">Desativado</span>}</h3>
          <button className="btn btn-secondary btn-small" type="button" disabled={busy.has('ativa')} onClick={() => void toggle()}>
            {data.ativa ? 'Desativar' : 'Reativar'}
          </button>
        </div>
      </section>
    </>
  );
}
