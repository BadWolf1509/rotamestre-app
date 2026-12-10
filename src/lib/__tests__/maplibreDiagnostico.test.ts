import {
  classificarErroInicializacaoMapa,
  diagnosticoDoErroMapa,
  montarUrlPosicaoGoogleMaps,
  montarUrlRotaFallbackGoogleMaps,
} from '../maplibreDiagnostico';

describe('classificarErroInicializacaoMapa', () => {
  it('identifica GPUInitializationError como webgl2_indisponivel', () => {
    const erro = new Error('WebGL2 is required to display this map');
    erro.name = 'GPUInitializationError';
    expect(classificarErroInicializacaoMapa(erro)).toBe('webgl2_indisponivel');
  });

  it('identifica mensagem de falha WebGL como webgl2_indisponivel', () => {
    expect(
      classificarErroInicializacaoMapa(new Error('Failed to initialize WebGL')),
    ).toBe('webgl2_indisponivel');
  });

  it('identifica TypeError e SyntaxError como estilo_rede', () => {
    expect(
      classificarErroInicializacaoMapa(new TypeError('Failed to fetch')),
    ).toBe('estilo_rede');
    expect(
      classificarErroInicializacaoMapa(new SyntaxError('Unexpected token <')),
    ).toBe('estilo_rede');
  });

  it('identifica erro HTTP do estilo como estilo_rede', () => {
    expect(
      classificarErroInicializacaoMapa(
        new Error('OpenFreeMap style error: 503'),
      ),
    ).toBe('estilo_rede');
  });

  it('cai em inicializacao para erros desconhecidos', () => {
    expect(classificarErroInicializacaoMapa(new Error('Algo inesperado'))).toBe(
      'inicializacao',
    );
    expect(classificarErroInicializacaoMapa(null)).toBe('inicializacao');
  });
});

describe('diagnosticoDoErroMapa', () => {
  it('mantém o título esperado para erro de carregamento', () => {
    expect(diagnosticoDoErroMapa('carregamento').titulo).toBe(
      'Erro ao carregar o mapa',
    );
  });

  it('orienta sobre aceleração gráfica quando WebGL2 está indisponível', () => {
    const diag = diagnosticoDoErroMapa('webgl2_indisponivel');
    expect(diag.titulo).toContain('navegador');
    expect(diag.instrucao).toContain('chrome://settings/system');
  });

  it.each([
    'webgl2_indisponivel',
    'estilo_rede',
    'contexto_perdido',
    'carregamento',
    'inicializacao',
  ] as const)('preenche todos os campos para %s', (causa) => {
    const diag = diagnosticoDoErroMapa(causa);
    expect(diag.causa).toBe(causa);
    expect(diag.titulo.length).toBeGreaterThan(0);
    expect(diag.descricao.length).toBeGreaterThan(0);
    expect(diag.instrucao.length).toBeGreaterThan(0);
  });
});

describe('montarUrlRotaFallbackGoogleMaps', () => {
  const sede = {
    ordem: 0,
    status: 'concluida',
    latitude: -7.06699,
    longitude: -34.84979,
    is_checkpoint: false,
  };

  it('retorna null quando não há coordenadas válidas', () => {
    expect(
      montarUrlRotaFallbackGoogleMaps([
        { ordem: 1, status: 'pendente', latitude: null, longitude: null },
        { ordem: 2, status: 'pendente', latitude: 0, longitude: 0 },
      ]),
    ).toBeNull();
  });

  it('retorna busca simples quando só existe ponto da unidade', () => {
    expect(montarUrlRotaFallbackGoogleMaps([sede])).toBe(
      'https://www.google.com/maps/search/?api=1&query=-7.06699,-34.84979',
    );
  });

  it('retorna busca simples quando há apenas 1 parada real sem ponto de partida', () => {
    expect(
      montarUrlRotaFallbackGoogleMaps([
        {
          ordem: 1,
          status: 'pendente',
          latitude: -7.1188,
          longitude: -34.8506,
          is_checkpoint: true,
        },
      ]),
    ).toBe('https://www.google.com/maps/search/?api=1&query=-7.1188,-34.8506');
  });

  it('monta rota com origem da unidade e paradas ordenadas', () => {
    const url = montarUrlRotaFallbackGoogleMaps([
      {
        ordem: 2,
        status: 'pendente',
        latitude: -7.14,
        longitude: -34.82,
        is_checkpoint: true,
      },
      sede,
      {
        ordem: 1,
        status: 'concluida',
        latitude: -7.11,
        longitude: -34.85,
        is_checkpoint: true,
      },
    ]);

    expect(url).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=-7.06699,-34.84979&destination=-7.14,-34.82&waypoints=-7.11,-34.85&travelmode=driving',
    );
  });

  it('prioriza pendentes quando há mais de 9 paradas reais e inclui todas se todas concluídas', () => {
    const paradas = Array.from({ length: 11 }, (_, idx) => ({
      ordem: idx + 1,
      status: idx < 3 ? 'concluida' : 'pendente',
      latitude: -7.1 - idx * 0.01,
      longitude: -34.85,
      is_checkpoint: true,
    }));

    const urlComPendentes = montarUrlRotaFallbackGoogleMaps([sede, ...paradas]);
    expect(urlComPendentes).not.toContain('-7.1,-34.85');
    expect(urlComPendentes).toContain('-7.13,-34.85');

    const todasConcluidas = paradas.map((p) => ({ ...p, status: 'concluida' }));
    const urlTodasConcluidas = montarUrlRotaFallbackGoogleMaps([
      sede,
      ...todasConcluidas,
    ]);
    expect(urlTodasConcluidas).toContain('-7.1,-34.85');
  });
});

describe('montarUrlPosicaoGoogleMaps', () => {
  it('retorna null para coordenadas inválidas ou (0,0)', () => {
    expect(montarUrlPosicaoGoogleMaps(null, -34.85)).toBeNull();
    expect(montarUrlPosicaoGoogleMaps(0, 0)).toBeNull();
    expect(montarUrlPosicaoGoogleMaps(NaN, -34.85)).toBeNull();
  });

  it('retorna link de busca para coordenada válida', () => {
    expect(montarUrlPosicaoGoogleMaps(-7.11, -34.85)).toBe(
      'https://www.google.com/maps/search/?api=1&query=-7.11,-34.85',
    );
  });
});
