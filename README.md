# voseo-check

Detecta voseo rioplatense en las líneas que agregas. Sin configuración, sin dependencias.

```
⚠️ 2 posible(s) voseo(s) argentino(s):

  docs/guia.md:12  «tenés» → tienes
    Si tenés dudas, abrí un issue.
  docs/guia.md:12  «abrí» → abre
    Si tenés dudas, abrí un issue.
```

## Instalación

```bash
npx voseo-check init
```

Deja el workflow de CI, el hook de pre-commit y un `.voseoignore` de ejemplo. Es idempotente: no pisa lo que ya exista.

## Uso

```bash
npx voseo-check
```

Sin argumentos elige el modo solo, en este orden:

| Contexto | Qué revisa |
|---|---|
| CI de GitHub sobre un PR | el diff contra la base del PR |
| Hay algo en el índice | lo que está staged (pre-commit) |
| Rama con base detectable | el diff contra `origin/HEAD`, `develop`, `main` o `master` |
| Nada de lo anterior | el repositorio completo |

**Solo mira líneas añadidas.** Un repo con voseo previo arrancaría en rojo y nadie volvería a mirarlo; revisando lo que entra, el problema se drena commit a commit.

### En CI

```yaml
- uses: actions/checkout@v4
  with: { fetch-depth: 0 }
- uses: bsantosio/voseo-check@v1
```

`fetch-depth: 0` hace falta para que exista la rama base con la que comparar.

Para que falle el build en vez de avisar:

```yaml
- uses: bsantosio/voseo-check@v1
  with: { strict: "true" }
```

### En el hook

```bash
npx --yes voseo-check --staged --quiet || true
```

## Configuración

Todo es opcional.

### `.voseoignore`

Rutas a excluir, con sintaxis tipo `.gitignore`. Los binarios, lockfiles y directorios de build ya se excluyen solos: esto es para decisiones de contenido.

```
CHANGELOG.md
docs/legacy/**
```

### `voseo.config.json`

```json
{
  "terms":  { "cachái": "entiendes" },
  "allow":  ["dale"],
  "strict": true
}
```

- **`terms`** — términos propios, además del diccionario base.
- **`allow`** — términos del diccionario base que este repo acepta.
- **`strict`** — falla en vez de avisar.

### Escape puntual

```md
Un ejemplo de voseo: "tenés". <!-- voseo-ok -->
```

## Qué detecta

Solo formas **inequívocas**: una forma entra al diccionario únicamente si no colisiona con ninguna palabra válida del español neutro. Por eso no hay un patrón genérico `/\w+ás\b/` — el futuro de tuteo (*harás*, *podrás*) y palabras comunes (*además*, *inglés*, *quizás*) caerían adentro.

**Exclusiones deliberadas:**

| Caso | Por qué |
|---|---|
| `abrí`, `seguí`, `escribí`, `viví` | homógrafos del pretérito: *yo abrí el archivo* es correcto |
| `creé`, `pasé`, `dejé` | idem: *yo creé el registro* |
| `dale` | imperativo de tuteo válido: *dale el archivo a Juan* |
| `acá`, `plata`, `auto`, `celular` | léxico compartido con otras variedades, incluida la chilena |

Si algo se te cuela o sobra, `terms` y `allow` en el config están para eso.

## API

```js
import { detectInText } from 'voseo-check'

detectInText('tenés que verlo')
// → [{ term: 'tenés', fix: 'tienes' }]
```

## Licencia

MIT
