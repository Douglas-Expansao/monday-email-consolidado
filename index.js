const express = require('express');
const { Resend } = require('resend');
const axios = require('axios');

const app = express();
app.use(express.json());

// ==================== CONFIGURAÇÕES ====================
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const MONDAY_API_TOKEN = process.env.MONDAY_API_TOKEN;
const BOARD_ID = process.env.BOARD_ID || '18402399902';
const GROUP_ID = process.env.GROUP_ID || 'group_mm13rn28'; // Grupo "Aprovado"

// E-mails (suporte a múltiplos separados por vírgula)
const EMAIL_TO = process.env.EMAIL_TO || 'douglas.gomes@consigaz.com.br';
const EMAIL_FROM = process.env.EMAIL_FROM || 'onboarding@resend.dev';
const EMAIL_BCC = process.env.EMAIL_BCC || '';

// Função para parsear lista de e-mails (separados por vírgula ou ponto-e-vírgula)
function parseEmails(emailStr) {
  if (!emailStr) return [];
  return emailStr.split(/[,;]/).map(e => e.trim()).filter(e => e.length > 0);
}

// IDs das colunas do quadro Monday
const COLUMNS = {
  fornecedor: 'name',
  notaFiscal: 'file8nxyed5q',
  numeroNF: 'numeric_mm1d557z',
  endereco: 'board_relation_mm13mmhk',
  categoria: 'dropdown_mm139ma4',
  valor: 'numeric_mm138kta',
  descricao: 'long_textbbysctwf',
  status: 'color_mm13f83m',
  vencimento: 'date_mm135b74',
  processamento: 'color_mm1dw7cf',
  emailEnviado: 'color_mm1dh1n'
};

const resend = new Resend(RESEND_API_KEY);

// ==================== FUNÇÕES AUXILIARES ====================

/**
 * Busca itens do grupo "Aprovado" no Monday.com via GraphQL
 */
async function fetchApprovedItems() {
  const query = `
    query {
      boards(ids: [${BOARD_ID}]) {
        groups(ids: ["${GROUP_ID}"]) {
          id
          title
          items_page(limit: 100) {
            items {
              id
              name
              column_values {
                id
                text
                type
              }
            }
          }
        }
      }
    }
  `;

  const response = await axios.post('https://api.monday.com/v2',
    { query },
    {
      headers: {
        'Authorization': MONDAY_API_TOKEN,
        'Content-Type': 'application/json',
        'API-Version': '2024-10'
      }
    }
  );

  if (response.data.errors) {
    throw new Error(`Monday API Error: ${JSON.stringify(response.data.errors)}`);
  }

  return response.data.data.boards[0].groups[0].items_page.items;
}

/**
 * Busca os assets (arquivos) de um item específico
 */
async function fetchItemAssets(itemId) {
  const query = `
    query {
      items(ids: [${itemId}]) {
        assets {
          id
          name
          public_url
          file_extension
        }
      }
    }
  `;

  const response = await axios.post('https://api.monday.com/v2',
    { query },
    {
      headers: {
        'Authorization': MONDAY_API_TOKEN,
        'Content-Type': 'application/json',
        'API-Version': '2024-10'
      }
    }
  );

  if (response.data.errors) {
    throw new Error(`Monday API Error (assets): ${JSON.stringify(response.data.errors)}`);
  }

  return response.data.data.items[0].assets;
}

/**
 * Faz download de um arquivo e retorna o buffer
 */
async function downloadFile(url) {
  const response = await axios.get(url, { responseType: 'arraybuffer' });
  return Buffer.from(response.data);
}

/**
 * Extrai o valor de uma coluna específica de um item
 */
function getColumnValue(item, columnId) {
  const col = item.column_values.find(c => c.id === columnId);
  return col ? (col.text || '') : '';
}

/**
 * Formata valor monetário para exibição
 */
function formatCurrency(value) {
  if (!value) return 'R$ 0,00';
  const num = parseFloat(value);
  return `R$ ${num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Formata data para exibição (YYYY-MM-DD -> DD/MM/YYYY)
 */
function formatDate(dateStr) {
  if (!dateStr) return '-';
  const parts = dateStr.split(' ')[0].split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

/**
 * Gera o HTML do e-mail com a tabela consolidada
 */
function generateEmailHtml(items) {
  const today = new Date().toLocaleDateString('pt-BR');
  
  let totalValor = 0;
  let tableRows = '';

  for (const item of items) {
    const valor = parseFloat(getColumnValue(item, COLUMNS.valor)) || 0;
    totalValor += valor;

    tableRows += `
      <tr>
        <td style="padding: 8px; border: 1px solid #ddd;">${item.name}</td>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${getColumnValue(item, COLUMNS.numeroNF)}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${getColumnValue(item, COLUMNS.categoria)}</td>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: right;">${formatCurrency(getColumnValue(item, COLUMNS.valor))}</td>
        <td style="padding: 8px; border: 1px solid #ddd;">${getColumnValue(item, COLUMNS.descricao)}</td>
        <td style="padding: 8px; border: 1px solid #ddd; text-align: center;">${formatDate(getColumnValue(item, COLUMNS.vencimento))}</td>
      </tr>
    `;
  }

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
    </head>
    <body style="font-family: Arial, sans-serif; color: #333; max-width: 900px; margin: 0 auto;">
      <div style="background-color: #0073ea; padding: 20px; border-radius: 8px 8px 0 0;">
        <h1 style="color: white; margin: 0; font-size: 22px;">Relatório de Notas Fiscais Aprovadas</h1>
        <p style="color: #e0e0e0; margin: 5px 0 0 0;">Data de envio: ${today}</p>
      </div>
      
      <div style="padding: 20px; border: 1px solid #ddd; border-top: none;">
        <p>Prezado(a),</p>
        <p>Segue abaixo o resumo das notas fiscais aprovadas para pagamento, juntamente com os respectivos PDFs em anexo.</p>
        
        <table style="width: 100%; border-collapse: collapse; margin: 20px 0; font-size: 13px;">
          <thead>
            <tr style="background-color: #0073ea; color: white;">
              <th style="padding: 10px 8px; border: 1px solid #0073ea; text-align: left;">Fornecedor</th>
              <th style="padding: 10px 8px; border: 1px solid #0073ea; text-align: center;">Nº NF</th>
              <th style="padding: 10px 8px; border: 1px solid #0073ea; text-align: left;">Categoria</th>
              <th style="padding: 10px 8px; border: 1px solid #0073ea; text-align: right;">Valor (R$)</th>
              <th style="padding: 10px 8px; border: 1px solid #0073ea; text-align: left;">Descrição</th>
              <th style="padding: 10px 8px; border: 1px solid #0073ea; text-align: center;">Vencimento</th>
            </tr>
          </thead>
          <tbody>
            ${tableRows}
          </tbody>
          <tfoot>
            <tr style="background-color: #f0f0f0; font-weight: bold;">
              <td style="padding: 10px 8px; border: 1px solid #ddd;" colspan="3">TOTAL (${items.length} notas)</td>
              <td style="padding: 10px 8px; border: 1px solid #ddd; text-align: right;">${formatCurrency(totalValor.toString())}</td>
              <td style="padding: 10px 8px; border: 1px solid #ddd;" colspan="2"></td>
            </tr>
          </tfoot>
        </table>
        
        <p style="font-size: 12px; color: #666;">
          <strong>Observação:</strong> Os PDFs das notas fiscais estão anexados a este e-mail.
        </p>
        
        <hr style="border: none; border-top: 1px solid #ddd; margin: 20px 0;">
        <p style="font-size: 11px; color: #999;">
          Este e-mail foi gerado automaticamente pelo sistema de pagamentos Monday.com.
        </p>
      </div>
    </body>
    </html>
  `;
}

/**
 * Atualiza a coluna "E-mail Enviado" para "Sim" no Monday
 */
async function updateEmailStatus(itemId) {
  const mutation = `
    mutation {
      change_simple_column_value(
        board_id: ${BOARD_ID},
        item_id: ${itemId},
        column_id: "${COLUMNS.emailEnviado}",
        value: "Sim"
      ) {
        id
      }
    }
  `;

  try {
    await axios.post('https://api.monday.com/v2',
      { query: mutation },
      {
        headers: {
          'Authorization': MONDAY_API_TOKEN,
          'Content-Type': 'application/json',
          'API-Version': '2024-10'
        }
      }
    );
  } catch (err) {
    console.error(`Erro ao atualizar status do item ${itemId}:`, err.message);
  }
}

/**
 * Função central para enviar o e-mail consolidado
 */
async function sendConsolidatedEmail(isTest = false) {
  console.log('Buscando itens aprovados...');
  const items = await fetchApprovedItems();

  if (items.length === 0) {
    console.log('Nenhum item encontrado no grupo Aprovado.');
    return { status: 'empty', message: 'Nenhum item encontrado no grupo Aprovado.' };
  }

  console.log(`Encontrados ${items.length} itens aprovados.`);

  // Coletar todos os PDFs de todos os itens
  const attachments = [];
  for (const item of items) {
    try {
      const assets = await fetchItemAssets(item.id);
      for (const asset of assets) {
        if (asset.public_url && asset.name.toLowerCase().endsWith('.pdf')) {
          console.log(`Baixando: ${asset.name}`);
          const fileBuffer = await downloadFile(asset.public_url);
          attachments.push({
            filename: asset.name,
            content: fileBuffer
          });
        }
      }
    } catch (err) {
      console.error(`Erro ao buscar assets do item ${item.id}:`, err.message);
    }
  }

  console.log(`Total de ${attachments.length} PDFs coletados.`);

  // Gerar HTML do e-mail
  const emailHtml = generateEmailHtml(items);

  // Preparar destinatários
  const toEmails = parseEmails(EMAIL_TO);
  const bccEmails = parseEmails(EMAIL_BCC);

  const subjectPrefix = isTest ? '[TESTE] ' : '';
  
  // Montar objeto de e-mail
  const emailPayload = {
    from: EMAIL_FROM,
    to: toEmails,
    subject: `${subjectPrefix}Notas Fiscais Aprovadas - ${new Date().toLocaleDateString('pt-BR')}`,
    html: emailHtml,
    attachments: attachments.map(att => ({
      filename: att.filename,
      content: att.content.toString('base64')
    }))
  };

  // Adicionar BCC se houver
  if (bccEmails.length > 0) {
    emailPayload.bcc = bccEmails;
  }

  console.log(`Enviando e-mail para: ${toEmails.join(', ')}`);
  if (bccEmails.length > 0) {
    console.log(`BCC: ${bccEmails.join(', ')}`);
  }

  // Enviar e-mail consolidado via Resend
  const { data, error } = await resend.emails.send(emailPayload);

  if (error) {
    console.error('Erro ao enviar e-mail:', error);
    return { status: 'error', error };
  }

  console.log('E-mail enviado com sucesso! ID:', data?.id);

  // Atualizar status "E-mail Enviado" para "Sim" em cada item
  for (const item of items) {
    await updateEmailStatus(item.id);
  }

  console.log('Status dos itens atualizados no Monday.');

  return {
    status: 'success',
    emailId: data?.id,
    itemsProcessed: items.length,
    attachmentsCount: attachments.length,
    sentTo: toEmails,
    bcc: bccEmails
  };
}

// ==================== ROTAS ====================

// Rota de saúde (para verificar se o servidor está rodando)
app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    service: 'Monday Email Consolidado',
    emailTo: EMAIL_TO,
    emailFrom: EMAIL_FROM,
    emailBcc: EMAIL_BCC || '(não configurado)',
    timestamp: new Date().toISOString()
  });
});

// Rota principal: Webhook do Monday.com
app.post('/webhook/monday', async (req, res) => {
  console.log('Webhook recebido:', JSON.stringify(req.body).substring(0, 200));

  // Responder ao challenge do Monday (verificação inicial)
  if (req.body.challenge) {
    console.log('Challenge recebido, respondendo...');
    return res.status(200).json({ challenge: req.body.challenge });
  }

  // Responder imediatamente para evitar timeout
  res.status(200).json({ status: 'processing' });

  try {
    const result = await sendConsolidatedEmail(false);
    console.log('Resultado do webhook:', JSON.stringify(result));
  } catch (error) {
    console.error('Erro geral no processamento:', error.message);
  }
});

// Rota de teste manual GET (para testar pelo navegador)
app.get('/test/send-email', async (req, res) => {
  try {
    console.log('Teste manual GET iniciado...');
    const result = await sendConsolidatedEmail(true);
    res.json(result);
  } catch (error) {
    console.error('Erro no teste GET:', error.message);
    res.status(500).json({ status: 'error', message: error.message });
  }
});

// Rota de teste manual POST (para testar sem o webhook do Monday)
app.post('/test/send-email', async (req, res) => {
  try {
    console.log('Teste manual POST iniciado...');
    const result = await sendConsolidatedEmail(true);
    res.json(result);
  } catch (error) {
    console.error('Erro no teste POST:', error.message);
    res.status(500).json({ status: 'error', message: error.message });
  }
});

// ==================== INICIAR SERVIDOR ====================
const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor rodando na porta ${PORT}`);
  console.log(`Board ID: ${BOARD_ID}`);
  console.log(`Group ID: ${GROUP_ID}`);
  console.log(`Email TO: ${EMAIL_TO}`);
  console.log(`Email FROM: ${EMAIL_FROM}`);
  console.log(`Email BCC: ${EMAIL_BCC || '(não configurado)'}`);
});
