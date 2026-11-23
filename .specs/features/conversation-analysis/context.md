# Conversation analysis Context

**Gathered:** 2026-11-23
**Spec:** `.specs/features/conversation-analysis/spec.md`
**Status:** Spec aprovado; pronto para design

---

## Feature Boundary

O gestor (admin) analisa o atendimento de cada loja: métricas de resposta a partir dos horários das mensagens (Fase 1) e leitura manual das conversas, com texto e áudio guardados por 60 dias e uma ficha de leitura (Fase 2). As duas fases saem juntas. Sem IA.

---

## Implementation Decisions

### Métricas de atendimento (Fase 1)

- Registrar as mensagens dos dois lados (cliente e loja), com horário e remetente. User: "fase 1: ótima, aprovo 100%".

### Análise de conteúdo (Fase 2)

- Sem IA por enquanto: o gestor lê as conversas. User: "quero fazer uma analise manual por enquanto. Eu mesmo leio as conversas".
- Texto das conversas guardado no TraceLead, lido só no `/admin`. User: "1. B" (arquivo de conversas no TraceLead).
- Conversas sem ref entram: "quero poder analisar conversas sem ref também, pois é um negócio local. Pessoas podem vir por indicação ou por terem passado na frente da loja".
- Clientes antigos ficam de fora: "ignora clientes antigos, esses já compraram e já são mais faceis de comprar novamente. não nos interessam".
- Áudios entram: "Dá pra eu trazer audios para o tracelead tambem?" (resposta: sim, com player no `/admin`).
- Áudios sem backup, em pasta própria, criptografados, fora do SQLite: "sem backup. salva os audios em pasta propria, criptografados, sem passar pelo sqlite".
- Retenção: "pode ser 60 dias".
- Botão "Ignorar contato": "pode inserir o botão 'ignorar contato'".
- Botão "Limpar conversa": "Insere também um botão para limpar a conversa, de forma que eu possa 'adiantar' o fim da retenção das mensagens. Após acionar o botão, novas mensagens daquele contato serão ignoradas, pois tudo que eu precisava eu já analisei".
- Ficha de leitura (qualidade do lead, motivo de perda, objeções, 6 critérios, marcadores, observação): "Proposta ficou boa"; listas: "está otimo".
- As duas fases numa especificação só: "Sim, mas vamos fazer as duas fases juntas".

### Agent's Discretion

Nenhuma área delegada.

### Declined / Undiscussed Gray Areas → Assumptions

Ver `Assumptions & Open Questions` no spec.

---

## Specific References

Nenhuma captura de tela nem referência visual: as telas seguem o `DESIGN.md`.

---

## Deferred Ideas

- Análise automática com IA, usando as fichas como exemplos rotulados.
- Transcrição de áudio.
- Guardar imagens, vídeos e documentos.
- Loja ver o retorno das fichas no `/painel`.

---

## Respostas de 2026-11-23

1. Texto fora do backup, em arquivo separado: "sim".
2. Modos por loja (Desligado, Só horários, Conteúdo): "ok".
3. Conversas iniciadas pela loja viram conversa sem contato: "ok".
4. Limpar conversa × Ignorar contato como descrito: "isso mesmo".
5. Faixas, "sem resposta" e follow-up: "perfeito, só um adendo: horário comercial precisa ser configurável no painel". Entendido como configurável na tela do `/admin`, sem código nem `.env`.
Aprovação: "tudo certo".
