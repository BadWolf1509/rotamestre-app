import { readFileSync } from 'fs';
import { join } from 'path';

const RAIZ = join(__dirname, '..', '..', '..');
const SW = readFileSync(join(RAIZ, 'public', 'sw.js'), 'utf8');

describe('public/sw.js – proteção do cache de mapas', () => {
  it('usa a versão rotamestre-v4 para invalidar caches antigos', () => {
    expect(SW).toContain("const CACHE_NAME = 'rotamestre-v4';");
  });

  it('não referencia mais basemaps.cartocdn.com', () => {
    expect(SW).not.toContain('basemaps.cartocdn.com');
  });

  it('verifica text/html e application/json para não envenenar cache de mapas com página de bloqueio', () => {
    expect(SW).toContain('isHtmlResponse');
    expect(SW).toContain('isJsonResponse');
    expect(SW).toContain('networkFirstMapStyle');
    expect(SW).toContain('cacheFirstMapAsset');
  });
});
