/**
 * Divide un texto largo en trozos que respetan los límites de Discord,
 * tratando los bloques de código Markdown como unidades indivisibles.
 * @param {string} text El texto completo a dividir.
 * @param {object} options Opciones de división.
 * @param {number} [options.maxLength=2000] Longitud máxima de cada trozo.
 * @returns {string[]} Un array con los mensajes listos para enviar.
 */
export function splitMessageProfessional(text, { maxLength = 2000 } = {}) {
  if (text.length <= maxLength) {
    return [text];
  }

  const parts = [];
  let currentPart = '';

  // La clave: dividimos el texto por bloques de código, pero mantenemos los delimitadores.
  const blocks = text.split(/(```[\s\S]*?```)/g);

  for (const block of blocks) {
    if (!block) continue;

    if (block.startsWith('```') && block.endsWith('```')) {
      if (currentPart.length > 0 && currentPart.length + block.length > maxLength) {
        parts.push(currentPart);
        currentPart = '';
      }

      if (block.length > maxLength) {
        if (currentPart.length > 0) {
          parts.push(currentPart);
          currentPart = '';
        }
        
        const lines = block.split('\n');
        const lang = lines.shift().replace('```', '').trim();
        lines.pop();
        
        let tempBlock = '```' + lang + '\n';
        for (const line of lines) {
          if (tempBlock.length + line.length + 5 > maxLength) { // +5 para '\n' y '```\n'
            tempBlock += '```';
            parts.push(tempBlock);
            tempBlock = '```' + lang + '\n';
          }
          tempBlock += line + '\n';
        }
        tempBlock += '```';
        parts.push(tempBlock);
        currentPart = '';
      } else {
        currentPart += block;
      }
    } else {
      const lines = block.split('\n');
      for (const line of lines) {
        if (currentPart.length + line.length + 1 > maxLength) {
          parts.push(currentPart);
          currentPart = line;
        } else {
          currentPart += (currentPart ? '\n' : '') + line;
        }
      }
    }
  }

  if (currentPart.length > 0) {
    parts.push(currentPart);
  }

  return parts;
}