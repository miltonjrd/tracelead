# Resultados, Funil e WhatsApp no Next - Context

**Gathered:** 2026-12-02
**Spec:** `.specs/features/next-panel-store/spec.md`
**Status:** Ready for design

## Feature Boundary

Etapa 2 da migração do painel da loja (AD-003): Resultados, Funil e o corpo da tela de WhatsApp no Next, mais três pendências de Contatos.

## Implementation Decisions

- Telas: "Resultados, Funil e WhatsApp (Recomendado)"
- Visual: "Igual ao atual (Recomendado)"
- Funil: "Tudo sem recarregar (Recomendado)"; excluir continua com a confirmação do navegador
- Resultados: "Trocar período sem recarregar (Recomendado)" e "Lembrar o período"
- O que é lembrado: "Atalho relativo e datas (Recomendado)"
- Falha ao trocar período: "Tenta novamente sem feedback"
- Pendências de Contatos: "Origem "Site" não grava", "Aviso sem recarregar" e "Segunda venda desatualizada"
- Segunda venda numa aba desatualizada: "Recusa com aviso (Recomendado)"

## Deferred Ideas

Reordenar etapas arrastando e Resultados que se atualiza sozinha: oferecidos e não escolhidos.
