# Backlog

Itens combinados com o usuário para fazer depois. Ainda sem spec.

## Atribuição de anúncios da Meta (clique para o WhatsApp)

- **Origem**: 2026-12-08. Cliente roda anúncios da Meta direto para o WhatsApp.
- **Lacuna**: a atribuição de hoje é só do Google Ads (`gclid`/UTMs via `t.js` e ref na mensagem). Anúncio da Meta que abre o WhatsApp não passa pelo site, então a conversa não se liga a campanha nem a anúncio. Nada no código trata `ctwa_clid`, `referral` ou `fbclid`, e as conversões só vão ao Google Ads, por CSV.
- **Escopo provável**:
  1. Ler a origem do anúncio na primeira mensagem (`referral` e `ctwa_clid`) e gravá-la no contato.
  2. Enviar Lead e Purchase à API de Conversões da Meta.
  3. Mostrar campanha e anúncio no painel e nos relatórios.
- **Dúvida a resolver antes**: se o Baileys (conexão por QR/código) entrega o `referral` de forma confiável. A Cloud API entrega, e já existe como modo alternativo (`whatsapp_mode = cloud`).
