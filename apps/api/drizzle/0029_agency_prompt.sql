-- drizzle-kit (`db:generate --name agency_prompt`) by schema.ts: `prompts_key_check` lets in the
-- new key `system.agency`, the agency's rules (stage 5, part 1). Then, by hand: its first version,
-- a draft the owner replaces in the «AI» section. Until then it tells the AI that the agency's
-- details are not filled in and not to make them up. Run again (the migration's row removed), it
-- adds nothing: the first version is written only while the key has none. The check is added
-- NOT VALID (stage 9, part 1): run again over the rows of the keys of migration 0050, it must not
-- refuse them — 0050 replaces it with the full check, validated, right after.
ALTER TABLE "prompts" DROP CONSTRAINT "prompts_key_check";--> statement-breakpoint
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_key_check" CHECK ("prompts"."key" in ('system.agency', 'system.role', 'system.sales', 'system.channel.whatsapp', 'service.greeting', 'service.handoff', 'service.after_lead')) NOT VALID;--> statement-breakpoint
INSERT INTO prompts (key, version, content, active)
SELECT 'system.agency', 1, $prompt$Сведения о турфирме ещё не заполнены. Не придумывай их: на вопросы об офисе, часах работы, оплате, рассрочке и услугах кроме туров отвечай, что это уточнит менеджер.

О компании: не заполнено (название, адрес офиса, часы работы).
Услуги: не заполнено (что есть кроме пакетных туров: визы, страховка, авиабилеты).
Оплата: не заполнено (способы оплаты, предоплата, рассрочка).
Чего не обещать: не заполнено (например, скидки или гарантию визы).$prompt$, true
WHERE NOT EXISTS (SELECT 1 FROM prompts WHERE key = 'system.agency');
