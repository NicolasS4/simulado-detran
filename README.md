# Simulado Teórico CNH

Plataforma web estática e independente para preparação para a prova teórica de legislação de trânsito (CTB). Funciona 100% no navegador (HTML, CSS e JavaScript puro), sem necessidade de backend ou etapa de build, pronta para hospedagem no **GitHub Pages**.

> **Aviso legal:** Projeto educacional independente baseado no Código de Trânsito Brasileiro (CTB). Não possui vínculo, afiliação ou endosso de órgãos públicos de trânsito.

---

## Recursos

- **Simulado Completo (30 questões / 40 min):** cronômetro regressivo, cartão de respostas lateral, marcação de questões para revisão, pontuação mínima de 20 acertos (66,7%), desempenho por matéria e gabarito comentado ao final.
- **Banco Completo (Sem Repetição):** percorre todas as questões do recorte filtrado com correção imediata e salvamento do progresso no navegador (`localStorage`), sem repetir itens já respondidos.
- **Flashcards de Memorização:** estudo ativo com pergunta, resposta correta, comentário explicativo e controle de cards dominados.
- **Sessões Rápidas e Revisão:** séries curtas de 10 questões, **Caderno de Erros** (alimentado automaticamente) e lista de **Questões Salvas**.
- **Filtros por Matéria e Dificuldade:** filtre por módulo, nível (`Fácil`, `Intermediário`, `Difícil`) ou apenas questões com sinalização gráfica.
- **Acompanhamento de Desempenho:** estatísticas gerais, precisão por matéria e histórico dos últimos simulados concluídos.
- **Tema Claro e Escuro:** alternância instantânea salva localmente no navegador.

---

## Banco de Questões

O arquivo `data/questoes.json` reúne **1.493 questões** distribuídas em quatro módulos:

| Módulo | Questões |
| --- | ---: |
| Na Direção da Segurança | 617 |
| Placas, Cores e Caminhos | 412 |
| Cuidar, Agir e Preservar | 260 |
| Escolhas e Consequências | 204 |

- **227 questões** contam com sinalização viária ilustrada em vetor (`assets/placas/`, com 90 arquivos `.svg`).

---

## Atalhos de Teclado

### Nos modos de Quiz e Simulado
- `A`–`D` ou `1`–`4`: selecionar alternativa
- `Enter`: avançar para a próxima questão
- `←` / `→`: navegar entre questões (Simulado Completo)
- `R`: marcar/desmarcar questão para revisão (Simulado Completo)

### Nos Flashcards
- `Espaço`: revelar resposta
- `1`: revisar depois
- `2`: marcar como dominado

---

## Estrutura da Pasta

```text
site/
├── .gitignore
├── .nojekyll
├── README.md
├── index.html
├── assets/
│   └── placas/          # 90 ícones vetoriais (.svg) de sinalização
├── css/
│   └── style.css
├── data/
│   └── questoes.json    # Banco com 1.493 questões comentadas
└── js/
    └── app.js
```

---

## Como Rodar Localmente

Como o site carrega `data/questoes.json` via `fetch`, utilize um servidor HTTP local (abrir o `index.html` via `file://` bloqueia o `fetch` na maioria dos navegadores — embora exista fallback de seleção manual do JSON):

```bash
python3 -m http.server 8000
```

Depois acesse `http://localhost:8000`.

---

## Publicação no GitHub Pages

Esta pasta (`site/`) é autocontida e já inclui `.nojekyll`. Para publicar apenas ela em um repositório próprio no GitHub:

1. Dentro da pasta `site/`, inicialize o repositório e faça o primeiro commit:
   ```bash
   git init
   git branch -M main
   git add .
   git commit -m "Versão inicial do Simulado Teórico CNH"
   ```
2. Conecte ao seu repositório no GitHub e envie os arquivos:
   ```bash
   git remote add origin https://github.com/SEU-USUARIO/SEU-REPOSITORIO.git
   git push -u origin main
   ```
3. No GitHub, acesse **Settings → Pages**, selecione **Deploy from a branch**, escolha a branch `main` e a pasta `/ (root)`, e salve.
