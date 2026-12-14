-- 014: Treasure Coast Tech Con 2027 venue -> TBD (owner request, 2026-12-14: comparing other locations).
-- Data only. Guarded on the old venue so an admin edit made since then is never overwritten.
-- Only the Tech Con row's location_name/address change. Date, time, price, registration and speakers are untouched.
-- domino_* and every other table are untouched.
UPDATE community_posts
   SET location_name = 'TBD',
       address = NULL,
       updated_at = now()
 WHERE slug = 'treasure-coast-tech-con-2027'
   AND program = 'techcon'
   AND location_name = 'Havert L. Fenn Center';
