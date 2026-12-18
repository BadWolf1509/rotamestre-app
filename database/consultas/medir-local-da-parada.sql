-- ============================================================================
-- Medição: o local indicado ao motorista bate com o local da entrega?
-- Criada em 18/12/2026, depois da confirmação do local da parada (#821).
--
-- Só leitura. Rode com:
--   npx supabase db query --remote --read-only --file database/consultas/medir-local-da-parada.sql
--
-- O que mede, por período (antes/depois do corte):
--   * distância entre o pino da parada e a posição do motorista ao concluir
--     (a posição de `motorista_locations` mais próxima de `concluida_em`, de
--     3 min antes a 1 min depois, com precisão de até 50 m);
--   * só medições "limpas": motorista parado (velocidade até 3 m/s) e sem
--     outra parada da rota concluída a menos de 90 s. Conclusão em lote ou
--     andando mede o hábito de concluir depois, não o pino;
--   * pulos com motivo `endereco_incorreto`, o sinal explícito (raro).
--
-- Linha de base medida em 18/12/2026 (paradas criadas de 01/08 a 17/12):
--   651 medições limpas; mediana 39 m; 25,3% a mais de 150 m; 9,7% a mais de 500 m.
--   Endereços repetidos com os motoristas parando sempre no mesmo ponto: 78;
--   13 deles com o pino a mais de 150 m desse ponto (erro de pino confirmado).
--
-- Partida e chegada ficam de fora (ordem 0 e a última ordem da rota).
-- A parada entra no período pela criação (`created_at`): é ali que o local foi
-- escolhido. Importação em lote não passa pela confirmação e cai no "depois"
-- do mesmo jeito; ela não é distinguível pelo banco.
-- ============================================================================
with parametros as (
  select timestamptz '2026-12-17 18:00-03' as corte,
         timestamptz '2026-08-01 00:00-03' as inicio
), ultimas as (
  select rota_id, max(ordem) as ultima from paradas group by rota_id
), concluidas as (
  select p.id, p.rota_id, p.latitude, p.longitude, p.concluida_em,
         case when p.created_at < prm.corte then '1 antes' else '2 depois' end as periodo
  from paradas p
  cross join parametros prm
  join ultimas u on u.rota_id = p.rota_id
  where p.status = 'concluida' and p.concluida_em is not null
    and p.ordem > 0 and p.ordem < u.ultima
    and p.latitude is not null
    and p.created_at >= prm.inicio
), medidas as (
  select c.*, l.dist, l.vel,
    exists (select 1 from paradas o
            where o.rota_id = c.rota_id and o.id <> c.id and o.status = 'concluida'
              and abs(extract(epoch from o.concluida_em - c.concluida_em)) < 90) as em_lote
  from concluidas c
  cross join lateral (
    select ml.velocidade as vel,
      2 * 6371000 * asin(sqrt(
        power(sin(radians(ml.latitude - c.latitude) / 2), 2) +
        cos(radians(c.latitude)) * cos(radians(ml.latitude)) *
        power(sin(radians(ml.longitude - c.longitude) / 2), 2))) as dist
    from motorista_locations ml
    where ml.rota_id = c.rota_id
      and ml.timestamp between c.concluida_em - interval '3 minutes'
                           and c.concluida_em + interval '1 minute'
      and (ml.precisao is null or ml.precisao <= 50)
    order by abs(extract(epoch from ml.timestamp - c.concluida_em))
    limit 1
  ) l
), limpas as (
  select * from medidas where coalesce(vel, 0) <= 3 and not em_lote
), pulos as (
  select case when p.created_at < prm.corte then '1 antes' else '2 depois' end as periodo,
         count(*) as pulos,
         count(*) filter (where p.motivo_skip = 'endereco_incorreto') as pulos_endereco_incorreto
  from paradas p cross join parametros prm
  where p.status = 'pulada' and p.created_at >= prm.inicio
  group by 1
)
select l.periodo,
  count(*) as medicoes_limpas,
  round(percentile_cont(0.5) within group (order by l.dist)::numeric) as mediana_m,
  round(100.0 * count(*) filter (where l.dist > 150) / count(*), 1) as pct_acima_150m,
  round(100.0 * count(*) filter (where l.dist > 500) / count(*), 1) as pct_acima_500m,
  max(pu.pulos) as pulos,
  max(pu.pulos_endereco_incorreto) as pulos_endereco_incorreto
from limpas l
left join pulos pu on pu.periodo = l.periodo
group by l.periodo
order by l.periodo;
