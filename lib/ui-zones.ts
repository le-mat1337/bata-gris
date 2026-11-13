// i18n-ignore-file: nombres propios de ciudades argentinas, iguales en español y en inglés (ADR-042).
// Zonas horarias de los hospitales en la interfaz (rework L4). El dato guardado sigue siendo el nombre IANA.
export const ARGENTINE_ZONES: { zone: string; city: string }[] = [
  { zone: "America/Argentina/Buenos_Aires", city: "Buenos Aires" },
  { zone: "America/Argentina/Catamarca", city: "Catamarca" },
  { zone: "America/Argentina/Cordoba", city: "Córdoba" },
  { zone: "America/Argentina/Jujuy", city: "Jujuy" },
  { zone: "America/Argentina/La_Rioja", city: "La Rioja" },
  { zone: "America/Argentina/Mendoza", city: "Mendoza" },
  { zone: "America/Argentina/Rio_Gallegos", city: "Río Gallegos" },
  { zone: "America/Argentina/Salta", city: "Salta" },
  { zone: "America/Argentina/San_Juan", city: "San Juan" },
  { zone: "America/Argentina/San_Luis", city: "San Luis" },
  { zone: "America/Argentina/Tucuman", city: "Tucumán" },
  { zone: "America/Argentina/Ushuaia", city: "Ushuaia" },
]

/** «Tucumán» para America/Argentina/Tucuman; otras zonas, por su último tramo legible. */
export function zoneCity(zone: string) {
  return ARGENTINE_ZONES.find((z) => z.zone === zone)?.city ?? zone.split("/").pop()?.replaceAll("_", " ") ?? zone
}
