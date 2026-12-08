# Conexão do WhatsApp por código Design

**Spec**: `.specs/features/whatsapp-pairing-code/spec.md`

## Architecture

Duas camadas mudam, nada novo é criado: o worker (`WhatsAppSessions`, API interna) e o painel Next (`/painel/whatsapp`).

```
form (telefone) → server action → askWorker POST /conectar {telefone} → internalApi valida → sessions.connect(id, {pairPhone})
                                                                    socket emite `qr` → requestPairingCode(phone) → status aguardando_codigo {code}
tela consulta GET a cada 2 s → StatusBody desenha o código
```

## Decisões

- **Pedido do código no evento `qr`.** O Baileys só aceita `requestPairingCode` com o socket já negociando; o primeiro `qr` é o sinal. Com `pairPhone` na sessão, o evento pede o código em vez de mostrar o QR. `pairPhone` é apagado depois do pedido, para um reenvio de `qr` não pedir outro código.
- **O número só vive na memória do worker** (`Session.pairPhone`) até o pedido. Nunca vai a log, banco ou status. O código vai no status e na resposta da API interna, e só ao painel da loja dona.
- **Estados.** `SessionStatus` ganha `aguardando_codigo {code}` e `codigo_expirado`. `desconectado` ganha `motivo?: 'codigo'` para a falha do pedido (recusa ou socket que fecha antes do código). A expiração reaproveita `QR_TIMEOUT_MS` e `cancelQr`.
- **Login incompleto.** `requestPairingCode` grava `creds.me` com `name: '~'` e `creds.pairingCode`, mas `creds.account` só existe depois do `pair-success`. Um login incompleto é `pairingCode` sem `account`. A expiração, a falha e o `disconnect` apagam as credenciais; `resume()` ignora e apaga um login assim, para o reinício não o reabrir.
- **Pedido repetido.** `connect()` já ignora sessão ativa; `aguardando_codigo` entra em `ACTIVE`.
- **Validação em um só lugar.** `src/lib/brPhone.ts` (`pairingPhone`) é usado pela server action (mensagem ao usuário) e pela API interna (400 se inválido), sem dependência nova.
- **Tela.** O formulário tem dois botões de envio no mesmo `<form>`: "Receber código" (com o campo) e "Conectar com QR code" (`formAction` próprio, sem número). "Copiar código" é a única parte de cliente nova.

## Reuso

`WhatsAppSessions.connect/expireQr/onClose`, `clearAuthState`, `askWorker`, `screenModel`, `StatusBody`, `test/fakeWhatsApp.ts`, `test/statusMarkup.ts`.
