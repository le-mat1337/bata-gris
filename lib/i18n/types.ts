import type { createTranslator, Messages, NamespaceKeys, NestedKeyOf } from "use-intl/core"

// Traductor de un espacio de nombres, el mismo tipo que devuelven useTranslations(), getTranslations() y
// translator(). Lo reciben las funciones de lib/ que arman texto para pantalla, copia y PDF a la vez.
export type TranslationNamespace = NamespaceKeys<Messages, NestedKeyOf<Messages>>
export type Translator<NS extends TranslationNamespace> = ReturnType<typeof createTranslator<Messages, NS>>
