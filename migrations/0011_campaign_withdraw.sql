-- v4 (14 Dec 2026): "Withdraw a sent message" (Ram's prototype message history: Hide from customer view /
-- Cancel scheduled test). The history row stays; withdrawn_at records when the message was taken off the passes.
ALTER TABLE campaigns ADD COLUMN withdrawn_at INTEGER;
