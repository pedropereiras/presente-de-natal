# 🎄 natal.ascii — presente de Natal interativo

Um site-presente para mandar por link: a pessoa abre, digita (ou confirma) o nome,
vê uma **árvore de Natal ASCII 3D** sendo montada na frente dela, gira a árvore
arrastando, brinca com as luzes/neve/música e, no final, abre um **cartão
personalizado** com a sua mensagem.

- **Zero dependências externas** — só Node.js puro (`node:http`), sem npm install de bibliotecas.
- **Sem banco de dados** — tudo mora em um único arquivo JSON editável.
- **Mobile-first** — feito para abrir no celular, com `100dvh` e alvos de toque grandes.
- **Acessível** — respeita `prefers-reduced-motion` (e aceita `?motion=reduce` na URL).

---

## 1. Como funciona a experiência

1. **Link personalizado** → `/juliana`, `/mae`, `/gui`… (a chave no JSON vira o link).
2. **Tela de boas-vindas** — a pessoa digita o nome dela e entra na festa.
3. **Montagem progressiva** da árvore em 6 etapas:
   1. tronco + copa nevada → 2. fita dourada → 3. bolas coloridas →
   4. luzes piscando → 5. presentes → 6. estrela.
4. **Saudação datilografada**: `FELIZ NATAL, JULIANNA`.
5. **“🎁 Abrir meu presente”** → cartão com a mensagem e a assinatura.

> Quem abrir sem link (ou com nome desconhecido) recebe a mensagem `default`
> do JSON — ninguém fica de fora.

---

## 2. Estrutura da pasta

```
natal/
├─ server.js              # servidor HTTP puro (estáticos + /api/config + SPA)
├─ package.json           # scripts npm (nenhuma dependência)
├─ data/
│  └─ gifts.json          # 👈 edite só este arquivo para personalizar
├─ public/
│  ├─ index.html          # as 3 telas: boas-vindas, árvore, cartão
│  ├─ css/
│  │  └─ styles.css       # tema noite, mobile-first, movimento reduzido
│  └─ js/
│     ├─ main.js          # fluxo da página: telas, datilografia, cartão, toast
│     ├─ scene.js         # render do canvas: projeção 3D, z-buffer ASCII, entrada
│     ├─ tree.js          # geração do modelo 3D (copa, fita, bolas, luzes, presentes)
│     ├─ audio.js         # melodia “Jingle Bells” sintetizada (Web Audio, muda por padrão)
│     └─ motion.js        # leitura de prefers-reduced-motion (+ ?motion=reduce)
└─ README.md
```

---

## 3. Personalizar as mensagens (`data/gifts.json`)

É o **único arquivo** que você precisa editar. Não toque no código.

```jsonc
{
  "version": 1,

  // usado quando não há link, ou quando o nome digitado não bate com ninguém
  "default": {
    "name": "",
    "message": "Se você chegou até aqui, é porque alguém te guarda com muito carinho…",
    "signature": "Com carinho, Pedro"
  },

  // frases curtas que aparecem ao tocar nas bolas da árvore
  "phrases": [
    "Você é uma das melhores coisas que aconteceram este ano.",
    "Um abraço apertado, do jeitinho que você gosta."
  ],

  // cada chave vira um link:  https://seu-site.com/juliana
  "people": {
    "juliana": {
      "name": "Juliana",                                  // como aparece na saudação
      "message": "Ju, obrigado por cada conversa boa…",   // corpo do cartão
      "signature": "Com todo o carinho, seu irmão"        // assinatura
    },
    "mae": {
      "name": "Mãe",
      "message": "Mãe, obrigado por ter sido meu porto seguro…",
      "signature": "Com amor, seu filho"
    }
  }
}
```

**Como adicionar mais uma pessoa**

1. Abra `data/gifts.json`.
2. Dentro de `"people"`, copie um bloco e cole um novo:

```jsonc
"caio": {
  "name": "Caio",
  "message": "Escreva aqui a mensagem que quer deixar…",
  "signature": "Firmeza, seu parceiro"
}
```

3. Salve. Pronto: o link `https://seu-site.com/caio` já existe.

**Dicas**

- A chave (`"caio"`) é o endereço: use letras minúsculas, sem acento, sem espaço.
- O nome é comparado sem acento e sem maiúsculas — `JULIANA`, `juliana` e
  `julianna` caem na mesma pessoa.
- Para reescrever o cartão de alguém, é só alterar `message`/`signature`.
- Mantenha aspas e vírgulas — o JSON é bem sensível a isso.

---

## 4. Rodar localmente

Requisitos: **Node.js 18 ou superior**.

```bash
# na pasta do projeto
npm start
```

Abra no navegador:

- <http://localhost:3000> — versão sem personalização
- <http://localhost:3000/juliana> — versão personalizada (se existir no JSON)

> **Importante:** abra pelo servidor (`npm start`), não dando duplo clique no
> `index.html`. O navegador bloquearia o carregamento do JSON por segurança.

Para desenvolvimento com reinício automático ao salvar:

```bash
npm run dev
```

A porta pode ser mudada com a variável de ambiente `PORT`:

```bash
PORT=8080 npm start
```

---

## 5. Publicar de graça

O projeto é um servidor Node comum, então qualquer hospedagem que rode `node`
serve. Abaixo os três caminhos mais fáceis.

### Opção A — Render (recomendado)

Plano gratuito e deploy direto do GitHub.

1. Coloque o projeto no GitHub (uma pasta, um repositório).
2. Acesse <https://render.com> e crie uma conta (dá para entrar com GitHub).
3. Clique em **New → Web Service** e conecte o repositório.
4. Preencha:
   - **Name:** `natal-ascii` (ou o que preferir)
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
5. No plano gratuito, escolha **Free** e clique em **Create Web Service**.
6. Aguarde o deploy (1–2 minutos). O Render entrega uma URL tipo
   `https://natal-ascii.onrender.com`.
7. Teste `https://natal-ascii.onrender.com/juliana`.

> ⚠️ No plano gratuito o serviço **dorme** após ~15 min sem uso: a primeira
> visita depois disso pode levar até 1 minuto para carregar. É só esperar.

### Opção B — Railway

1. Acesse <https://railway.app> e entre com o GitHub.
2. **New Project → Deploy from GitHub repo** e escolha o projeto.
3. O Railway detecta o Node sozinho. Se pedir, defina:
   - **Start command:** `npm start`
4. Em **Settings → Networking**, clique em **Generate Domain** para ganhar
   uma URL pública (tipo `https://natal-ascii-production.up.railway.app`).
5. Teste `https://sua-url/juliana`.

> O plano gratuito tem saldo mensal de uso; para um site leve como este,
> costuma bastar para dezembro inteiro.

### Opção C — Fly.io

Um pouco mais técnico, mas com excelente performance (tem região em São Paulo).

1. Instale a CLI: <https://fly.io/docs/flyctl/install/> e rode `fly auth login`.
2. Crie um `Dockerfile` na raiz do projeto com este conteúdo:

   ```dockerfile
   FROM node:20-alpine
   WORKDIR /app
   COPY package*.json ./
   RUN npm install --omit=dev
   COPY . .
   EXPOSE 8080
   CMD ["node", "server.js"]
   ```

3. Na pasta do projeto:

   ```bash
   fly launch --no-deploy   # aceite as perguntas, escolha a região gru (São Paulo)
   fly deploy
   ```

4. Gere o endereço e teste:

   ```bash
   fly certs add   # opcional, para domínio próprio
   fly ssh console # opcional, diagnóstico
   ```

> O servidor já respeita a variável `PORT`, então não é preciso mudar nada.

### Depois do deploy — enviar para alguém

Basta mandar o link personalizado:

```
https://seu-site.onrender.com/juliana
```

A pessoa abre no celular, digita o nome e a mágica acontece. 🎁

---

## 6. Detalhes técnicos (se quiser mexer)

| Assunto            | Onde                                                                 |
| ------------------ | -------------------------------------------------------------------- |
| Modelo 3D da árvore| `public/js/tree.js` — tronco, copa, fita, bolas, luzes, presentes     |
| Renderização       | `public/js/scene.js` — projeção, z-buffer por célula, estrela, neve   |
| Melodia            | `public/js/audio.js` — “Jingle Bells” sintetizada (132 BPM)          |
| Fluxo/UI           | `public/js/main.js` — telas, datilografia, cartão, toast              |
| Servidor           | `server.js` — estáticos, `/api/config`, fallback de rotas             |

- A árvore é desenhada **caractere por caractere** em um único `<canvas>`, com
  buffer de profundidade — é o que dá o visual de terminal 3D.
- O PRNG é semeado de forma fixa: **a árvore é idêntica para todo mundo**.
- A estrela é um *billboard* (sempre de frente para a câmera) rasterizado na
  mesma grade de caracteres.
- Nada de fontes externas: só pilhas de fontes do sistema.

---

## 7. Solução de problemas

| Problema                                            | Solução                                                        |
| --------------------------------------------------- | -------------------------------------------------------------- |
| Tela em branco ao abrir `/juliana`                   | Rode `npm start` e acesse pelo servidor, não pelo arquivo.      |
| Não toca música                                     | Toque no botão **música** — o navegador exige um gesto primeiro.|
| Árvore não monta / animação estranha                 | Ative “movimento reduzido” no sistema ou use `?motion=reduce`.  |
| Link de uma pessoa não abre personalizado            | Confira a chave no `gifts.json` (minúscula, sem acento).        |
| Site dormindo no Render                              | É o plano gratuito: espere ~1 minuto e recarregue.             |
| Quero trocar a cor/estilo da árvore                 | Ajuste as paletas em `scene.js` e os textos em `styles.css`.    |

---

Feito com carinho para o Natal. 🎄✨
