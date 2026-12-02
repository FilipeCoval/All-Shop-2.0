import assert from 'node:assert/strict';
import { clampFloatingAssistantPosition, defaultFloatingAssistantPosition } from '../src/domain/floatingAssistant';

const viewport = { width: 390, height: 844 };

assert.deepEqual(
  defaultFloatingAssistantPosition(viewport, 64, 112),
  { x: 318, y: 668 },
  'Num produto móvel, a Rofi deve começar acima da barra fixa do carrinho.',
);
assert.deepEqual(
  defaultFloatingAssistantPosition(viewport, 64),
  { x: 318, y: 772 },
  'Fora do produto, a posição inicial pode usar o canto inferior.',
);
assert.deepEqual(
  clampFloatingAssistantPosition({ x: -200, y: 2000 }, viewport, 64),
  { x: 8, y: 772 },
  'A Rofi deve permanecer totalmente dentro do ecrã.',
);
assert.deepEqual(
  clampFloatingAssistantPosition({ x: 900, y: -20 }, { width: 844, height: 390 }, 64),
  { x: 772, y: 8 },
  'A posição guardada deve ser corrigida após rodar o telemóvel.',
);

console.log('Floating assistant regressions: OK');

