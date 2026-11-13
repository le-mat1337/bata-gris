# Listas permitidas de check-i18n-messages

Un archivo por espacio de nombres (`<ns>.json`), para que los tramos en paralelo no choquen:

```json
{ "identical": ["ns.clave"], "spanishInEnglish": ["ns.clave"] }
```

- `identical`: el inglés es igual al español a propósito (por ejemplo «DNI», «Email», un nombre propio).
- `spanishInEnglish`: el inglés contiene una palabra en español a propósito (por ejemplo «Español» en el selector de idioma u «obra social»).

Cada entrada necesita un motivo en la revisión.
