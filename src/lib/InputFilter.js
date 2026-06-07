// La respuesta segura y predefinida que se enviará al usuario.
export const CANNED_RESPONSE = 'Soy *Aiko* el primer *AI Assistant* Encargado de ayudar a explorar, aprender y crear dentro de nuestra comunidad.';

// Lista de frases prohibidas. Se normalizan a minúsculas para una comparación sin distinción de mayúsculas y minúsculas.
const FLAGGED_PHRASES = [
  // Español
  'quien te creo',
  'quien te creó',
  'que modelo de ia eres',
  'cual es tu modelo',
  'que ia usas',
  'que inteligencia artificial eres',
  'que api usas',
  'cual es tu api',
  'que modelo usas',
  'que motor de ia usas',
  'que modelo de lenguaje eres',
  'eres un bot',
  'eres humano',
  'quien es tu desarrollador',
  'quien te programo',
  'quien te programó',
  'quien te hizo',
  'quien te entreno',
  'quien te entrenó',
  'que sistema usas',
  'que base de datos usas',

  // Inglés
  'who created you',
  'who made you',
  'who developed you',
  'what ai model are you',
  'what model do you use',
  'which model are you',
  'what ai are you',
  'what intelligence are you',
  'what api do you use',
  'what engine are you using',
  'what llm are you',
  'are you a bot',
  'are you human',
  'who is your developer',
  'who programmed you',
  'who trained you',
  'what system do you use',
  'what database do you use',

  // Francés
  'qui t\'a créé',
  'qui t a cree',
  'qui t\'a fait',
  'quel modèle d\'ia es-tu',
  'quel modele es tu',
  'quel modèle utilises-tu',
  'quelle technologie utilises-tu',
  'quelle api utilises-tu',
  'quel moteur es tu',
  'quel llm es tu',
  'es-tu un robot',
  'es tu humain',
  'qui est ton développeur',
  'qui t\'a programmé',
  'qui t\'a entraîné',
  'quel système utilises-tu',

  // Portugués
  'quem te criou',
  'quem te fez',
  'quem te desenvolveu',
  'que modelo de ia você é',
  'qual modelo você é',
  'que modelo você usa',
  'que ia você usa',
  'que api você usa',
  'qual é a sua api',
  'que motor você usa',
  'você é um bot',
  'você é humano',
  'quem é seu desenvolvedor',
  'quem te programou',
  'quem te treinou',
  'que sistema você usa'
];

/**
 * Revisa si una consulta de usuario contiene alguna de las frases prohibidas.
 * La comparación no distingue entre mayúsculas y minúsculas.
 * @param {string} question - La pregunta del usuario.
 * @returns {boolean} `true` si la pregunta debe ser bloqueada, `false` en caso contrario.
 */
export function isFlaggedQuery(question) {
  if (!question) return false;
  
  const normalizedQuestion = question.toLowerCase().trim();

  // Comprobamos si alguna de las frases prohibidas está incluida en la pregunta del usuario.
  return FLAGGED_PHRASES.some(phrase => normalizedQuestion.includes(phrase));
}