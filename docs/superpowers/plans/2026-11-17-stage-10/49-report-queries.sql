-- Stage 10, part 49: read-only queries for the coordinator's report «before and after» (the task of
-- 01.12.2026, items 9 and 10). Nothing here writes. Run on the server:
--   docker exec -i amin-db-1 psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v days=14 < 49-report-queries.sql
-- (the user and the database as the container has them; `-v days=N` — the window, 14 by default
-- below). The trace (`ai_tool_traces`) exists from the deploy of part 49 on: queries 3, 6, 7 and 8
-- tell nothing of the days before it; 3b and 6b read `tool_calls` (90 days, conversations of
-- customers not erased only).
\if :{?days}
\else
\set days 14
\endif

-- 1. The price of a reply: replies, average and total in US dollars, by day and source.
SELECT (created_at AT TIME ZONE 'Asia/Bishkek')::date AS day, source,
  count(*) AS replies,
  round(avg(cost_usd)::numeric, 5) AS avg_usd,
  round(sum(cost_usd)::numeric, 4) AS sum_usd
FROM ai_runs
WHERE source IN ('chat', 'test_chat') AND status = 'replied'
  AND created_at > now() - make_interval(days => :days)
GROUP BY 1, 2 ORDER BY 1, 2;

-- 2. The time of a reply: the median and 90 % in seconds, the steps, by model and effort.
SELECT model, effort, count(*) AS replies,
  round((percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_ms) / 1000)::numeric, 1) AS p50_s,
  round((percentile_cont(0.9) WITHIN GROUP (ORDER BY duration_ms) / 1000)::numeric, 1) AS p90_s,
  round(avg(steps)::numeric, 2) AS avg_steps
FROM ai_runs
WHERE source IN ('chat', 'test_chat') AND status = 'replied' AND duration_ms IS NOT NULL
  AND created_at > now() - make_interval(days => :days)
GROUP BY 1, 2 ORDER BY 1, 2;

-- 3. Requests to the suppliers a reply with a list (the trace: a tool told customer_gets_list):
-- the requests of the searches the AI made while the run went (the searches of the AI have no
-- manager; those of the test chat no conversation either). A search the cache gave back is no row.
WITH listed AS (
  SELECT r.id, r.conversation_id, r.created_at,
    coalesce(r.finished_at, r.created_at + interval '10 minutes') AS until
  FROM ai_runs r
  WHERE r.source IN ('chat', 'test_chat') AND r.created_at > now() - make_interval(days => :days)
    AND EXISTS (
      SELECT 1 FROM ai_tool_traces t
      WHERE t.ai_run_id = r.id AND t.result ->> 'customer_gets_list' = 'true'
    )
), asked AS (
  SELECT l.id, coalesce(sum((s ->> 'requests')::int), 0) AS requests, count(DISTINCT se.id) AS searches
  FROM listed l
  LEFT JOIN searches se ON se.created_at BETWEEN l.created_at AND l.until
    AND se.manager_id IS NULL AND se.conversation_id IS NOT DISTINCT FROM l.conversation_id
  LEFT JOIN LATERAL jsonb_array_elements(se.supplier_results) AS s ON true
  GROUP BY l.id
)
SELECT count(*) AS replies_with_list,
  round(avg(requests), 1) AS requests_avg,
  percentile_cont(0.5) WITHIN GROUP (ORDER BY requests) AS requests_p50,
  max(requests) AS requests_max,
  round(avg(searches), 1) AS searches_avg
FROM asked;

-- 3b. The same without the trace (before part 49): the runs whose calls of search_tours told
-- customer_gets_list (tool_calls: conversations of customers not erased only).
WITH listed AS (
  SELECT DISTINCT r.id, r.conversation_id, r.created_at,
    coalesce(r.finished_at, r.created_at + interval '10 minutes') AS until
  FROM ai_runs r JOIN tool_calls c ON c.ai_run_id = r.id
  WHERE r.created_at > now() - make_interval(days => :days)
    AND c.output ->> 'customer_gets_list' = 'true'
)
SELECT count(*) AS replies_with_list, round(avg(requests), 1) AS requests_avg
FROM (
  SELECT l.id, coalesce(sum((s ->> 'requests')::int), 0) AS requests
  FROM listed l
  LEFT JOIN searches se ON se.created_at BETWEEN l.created_at AND l.until
    AND se.conversation_id IS NOT DISTINCT FROM l.conversation_id AND se.manager_id IS NULL
  LEFT JOIN LATERAL jsonb_array_elements(se.supplier_results) AS s ON true
  GROUP BY l.id
) x;

-- 4. The searches of the links at Booking.com a day: passes, hotels found, dollars.
SELECT (created_at AT TIME ZONE 'Asia/Bishkek')::date AS day, count(*) AS passes,
  count(*) FILTER (WHERE status = 'replied') AS replied,
  round(sum(cost_usd)::numeric, 4) AS sum_usd
FROM ai_runs
WHERE source = 'hotel_link' AND created_at > now() - make_interval(days => :days)
GROUP BY 1 ORDER BY 1;
-- 4b. The queue of the night now: pending hotels shown in 30 days, against all pending.
SELECT count(*) FILTER (WHERE booking_status = 'pending' AND shown_at > now() - interval '30 days') AS night_queue,
  count(*) FILTER (WHERE booking_status = 'pending') AS pending_all,
  count(*) FILTER (WHERE shown_at > now() - interval '30 days') AS shown_30_days
FROM hotel_links;

-- 5. The runs thrown away (superseded): their share by day, conversations of customers.
SELECT (created_at AT TIME ZONE 'Asia/Bishkek')::date AS day, count(*) AS runs,
  count(*) FILTER (WHERE status = 'superseded') AS superseded,
  round(100.0 * count(*) FILTER (WHERE status = 'superseded') / nullif(count(*), 0), 1) AS superseded_pct,
  round(sum(cost_usd) FILTER (WHERE status = 'superseded')::numeric, 4) AS superseded_usd
FROM ai_runs
WHERE source = 'chat' AND created_at > now() - make_interval(days => :days)
GROUP BY 1 ORDER BY 1;

-- 6. The repeats of a tool in a run (the trace): answered from the run (same_as_before), and the
-- same tool with the same parameters that still went to the tool (a failure, a partial answer, a
-- tool that does something).
SELECT name, count(*) AS calls,
  count(*) FILTER (WHERE result ->> 'same_as_before' = 'true') AS answered_again,
  round(avg(duration_ms)) AS avg_ms, max(duration_ms) AS max_ms
FROM ai_tool_traces
WHERE created_at > now() - make_interval(days => :days)
GROUP BY 1 ORDER BY 2 DESC;
SELECT name, count(*) AS runs_with_a_repeat
FROM (
  SELECT ai_run_id, name, params
  FROM ai_tool_traces
  WHERE created_at > now() - make_interval(days => :days)
    AND coalesce(result ->> 'same_as_before', '') <> 'true'
  GROUP BY 1, 2, 3 HAVING count(*) > 1
) x
GROUP BY 1 ORDER BY 2 DESC;
-- 6b. The same of the time before the trace: the calls of tools with the same input in a run.
SELECT name, count(*) AS runs_with_a_repeat
FROM (
  SELECT ai_run_id, name, input FROM tool_calls
  WHERE created_at > now() - make_interval(days => :days)
  GROUP BY 1, 2, 3 HAVING count(*) > 1
) x
GROUP BY 1 ORDER BY 2 DESC;

-- 7. The chains of the steps: the tools of a replied run in their order, the commonest first.
SELECT chain, count(*) AS runs
FROM (
  SELECT r.id, coalesce(string_agg(t.name, ' > ' ORDER BY t.step, t.created_at), '(no tool)') AS chain
  FROM ai_runs r LEFT JOIN ai_tool_traces t ON t.ai_run_id = r.id
  WHERE r.source IN ('chat', 'test_chat') AND r.status = 'replied'
    AND r.created_at > now() - make_interval(days => :days)
  GROUP BY r.id
) x
GROUP BY 1 ORDER BY 2 DESC LIMIT 30;
SELECT steps, count(*) AS runs FROM ai_runs
WHERE source IN ('chat', 'test_chat') AND status = 'replied'
  AND created_at > now() - make_interval(days => :days)
GROUP BY 1 ORDER BY 1;

-- 8. compare_departures: how long, how many cities and what came back.
SELECT count(*) AS calls, round(avg(duration_ms) / 1000.0, 1) AS avg_s, max(duration_ms) / 1000 AS max_s,
  round(avg(jsonb_array_length(params -> 'departures')), 1) AS cities_avg
FROM ai_tool_traces
WHERE name = 'compare_departures' AND created_at > now() - make_interval(days => :days);

-- 9. The version of the rules of the sales after 0092: 14 594 characters on the server (19 887 before), 14 429 on a fresh database.
SELECT version, char_length(content) AS chars, created_at
FROM prompts WHERE key = 'system.sales' ORDER BY version DESC LIMIT 3;

-- 10. The study of a family's hotels is in the log of the worker, not here:
--   docker logs amin-worker-1 --since 72h 2>&1 | grep '"msg":"ai list studied"' \
--     | jq -c '{shortlist, studied, listed, listedStudied, deepest}' | sort | uniq -c | sort -rn
-- `deepest` — the farthest place of the shortlist a listed hotel took: steadily below
-- `search.studyHotels` (12) — fewer hotels may be studied.
