# Monday.com - Email Consolidado de Notas Aprovadas

Serviço backend que recebe um webhook do Monday.com e envia um único e-mail consolidado com todos os PDFs e uma tabela das notas fiscais aprovadas.

## Variáveis de Ambiente

| Variável | Descrição |
|:---|:---|
| `RESEND_API_KEY` | Chave da API do Resend |
| `MONDAY_API_TOKEN` | Token de API do Monday.com |
| `BOARD_ID` | ID do quadro de Pagamentos |
| `GROUP_ID` | ID do grupo "Aprovado" |
| `EMAIL_TO` | E-mail do destinatário |
| `EMAIL_FROM` | E-mail do remetente (domínio verificado no Resend) |

## Deploy no Render

1. Conecte este repositório ao Render
2. Configure as variáveis de ambiente
3. O serviço iniciará automaticamente

## Rotas

- `GET /` - Health check
- `POST /webhook/monday` - Webhook do Monday.com
- `POST /test/send-email` - Teste manual de envio
