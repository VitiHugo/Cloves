# Cloves — Laboratório de Harmonia

O **Cloves** é uma aplicação web interativa para estudar leitura musical, acordes e harmonia. A prática combina partitura, áudio, exercícios com correção imediata e, quando disponível, entrada por controlador MIDI.

![Tela de exercícios de acordes e inversões do Cloves](docs/images/cloves-home.jpg)

## O que dá para praticar

- **Acordes e inversões:** identificar tríades maiores e menores pela pauta e pela nota mais grave, com atenção especial às inversões de Ré menor.
- **Armaduras de clave:** reconhecer sustenidos e bemóis e comparar tonalidades maiores com suas relativas menores.
- **Leitura à primeira vista:** treinar padrões e movimentos melódicos na pauta em clave de sol.
- **Funções harmônicas:** avançar por cinco fases, da sensação de repouso e tensão até a construção e transposição de progressões.
- **Cifras no pulso:** reconhecer cifras e responder no ritmo do exercício.
- **Áudio e MIDI:** ouvir acordes e sequências; usar um controlador compatível para responder em exercícios selecionados.
- **Dificuldade ajustável:** escolher entre os níveis Guiado, Intermediário e Avançado.

As explicações usam os nomes das notas em português: Dó, Ré, Mi, Fá, Sol, Lá e Si.

## Tecnologias

- TypeScript
- Vite
- Web Audio API para reprodução sonora
- Web MIDI API para controladores MIDI compatíveis
- HTML e CSS responsivos

## Executar localmente

Requisitos: Node.js 22 LTS ou superior e npm.

```bash
npm install
npm run dev
```

O Vite exibirá no terminal o endereço local para abrir no navegador.

## Comandos

```bash
npm run check   # Verifica os tipos TypeScript
npm test        # Executa os testes automatizados
npm run build   # Testes, verificação TypeScript e build de produção
```

Os arquivos finais do build são gerados em `dist/`. Essa pasta e `node_modules/` são ignorados pelo Git; o `package-lock.json` está versionado para manter as dependências consistentes.

## Estrutura do projeto

```text
src/       Aplicação, exercícios, teoria musical, áudio, MIDI e notação
public/    Recursos estáticos e licenças
tests/     Testes de teoria musical e exercícios harmônicos
docs/      Documentação de conteúdo e metodologia
```

## Controlador MIDI

A integração usa a Web MIDI API. A disponibilidade depende do navegador, do sistema operacional e da permissão concedida pelo usuário. Conecte o instrumento, autorize o acesso MIDI no navegador e selecione a entrada oferecida pelo sistema.

## Publicação

O arquivo `.openai/hosting.json` contém o identificador do Site privado Cloves usado na hospedagem atual. Se este código for publicado como um Site diferente, atualize o identificador para o novo projeto. O arquivo não é necessário para executar o Cloves localmente.

## Documentação

- [Variações dos exercícios de funções harmônicas](docs/harmonia-funcoes.md)
