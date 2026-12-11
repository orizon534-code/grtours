-- GR Tours trip planner: new categories + 29 new places (run ONCE in Supabase > SQL Editor)
-- Safe to run again: it never adds the same place twice and never deletes anything.
-- Changes: 1) the category list now also accepts the main website's categories,
--          2) Murdeshwar and Udupi get the same category the main website gives them,
--          3) the new places are added to the saved places list.

-- 1) Accept the new category codes (anything unknown still becomes 'town', as before)
create or replace function public._category(p text) returns text
language sql immutable as $$
  select case when p in ('temple','beach','waterfall','hills','island','town','stay','food','drive',
                         'landmark','heritage','fort','waterway','boating')
             then p else 'town' end;
$$;

-- 2) Match the main website: Murudeshwar = Iconic Landmark, Udupi = Cultural Heritage
update public.places set category = 'landmark' where name = 'Murdeshwar Temple and Shiva Statue';
update public.places set category = 'heritage' where name = 'Udupi Sri Krishna Matha';

-- 3) New places (no map pin yet: "Open in Maps" searches the name; paste a Google Maps link in the admin to set the exact pin)
insert into public.places (name, category, region, description, sort)
select v.name, v.category, v.region, v.description, v.sort
from (values
  ('Mangrove Boardwalk, Honnavar', 'waterway', 'Uttara Kannada', 'A wooden walkway through the mangroves near Honnavar. An easy, shaded walk.', 330),
  ('Sharavathi Backwater Boating', 'boating', 'Uttara Kannada', 'A boat ride on the calm Sharavathi backwaters near Honnavar, past mangroves, small islands and fishing villages.', 340),
  ('Hanging Bridge', 'landmark', 'Uttara Kannada', 'A suspension footbridge over the river. Good for photos from the middle.', 350),
  ('Gunavanteshwara Temple', 'temple', 'Uttara Kannada', 'An old temple at Gunavante village near Honnavar.', 360),
  ('Vibhooti Falls', 'waterfall', 'Uttara Kannada', 'A forest waterfall near Yana, reached by a short walk. Best after the monsoon.', 370),
  ('Sringeri Sharada Temple', 'temple', 'Chikkamagaluru', 'The Sharada temple of the Sringeri math on the banks of the Tunga river.', 380),
  ('Horanadu Annapoorneshwari Temple', 'temple', 'Chikkamagaluru', 'The temple of Goddess Annapoorneshwari in the hills of Chikkamagaluru. Free meals are served to visitors.', 390),
  ('Mantralayam', 'temple', 'Andhra Pradesh', 'The Sri Raghavendra Swamy Matha on the banks of the Tungabhadra river.', 400),
  ('Sowthadka Mahaganapati Temple', 'temple', 'Dakshina Kannada', 'An open-air Ganesha shrine with no walls or roof, near Kokkada.', 410),
  ('Kadri Manjunatha Temple', 'temple', 'Dakshina Kannada', 'An old Shiva temple in Mangaluru, with sacred water tanks on the hill behind it.', 420),
  ('Mangaladevi Temple', 'temple', 'Dakshina Kannada', 'The temple of Goddess Mangaladevi, after whom Mangaluru is named.', 430),
  ('Panambur Beach', 'beach', 'Dakshina Kannada', 'A wide, popular beach in Mangaluru, busy in the evenings.', 440),
  ('Kateel Durgaparameshwari Temple', 'temple', 'Dakshina Kannada', 'The temple of Goddess Durgaparameshwari on an island in the Nandini river.', 450),
  ('Kudroli Gokarnanatha Temple', 'temple', 'Dakshina Kannada', 'A large Shiva temple in Mangaluru, famous for its Dasara celebrations.', 460),
  ('Kapu Beach', 'beach', 'Udupi', 'A beach with an old lighthouse on the rocks, between Udupi and Mangaluru.', 470),
  ('Anegudde Vinayaka Temple', 'temple', 'Udupi', 'A Ganesha temple on a small hill at Kumbashi, near Kundapura.', 480),
  ('Kumbashi Durgaparameshwari Temple', 'temple', 'Udupi', 'The Durgaparameshwari temple at Kumbashi, near Kundapura.', 490),
  ('Kota Amrutheshwari Temple', 'temple', 'Udupi', 'The temple of Goddess Amrutheshwari at Kota, between Udupi and Kundapura.', 500),
  ('Dharmasthala drop', 'drive', 'Dakshina Kannada', 'Drop at Dharmasthala, at your hotel or near the temple.', 510),
  ('Kukke Subramanya drop', 'drive', 'Dakshina Kannada', 'Drop at Kukke Subramanya, at your hotel or near the temple.', 520),
  ('Sringeri drop', 'drive', 'Chikkamagaluru', 'Drop at Sringeri, at your hotel or near the temple.', 530),
  ('Horanadu drop', 'drive', 'Chikkamagaluru', 'Drop at Horanadu, at your hotel or near the temple.', 540),
  ('Gokarna drop', 'drive', 'Uttara Kannada', 'Drop at Gokarna, at your hotel, the temple or the beach.', 550),
  ('Kollur drop', 'drive', 'Udupi', 'Drop at Kollur, at your hotel or near the temple.', 560),
  ('Mangaluru Central railway station drop', 'drive', 'Dakshina Kannada', 'Drop at Mangaluru Central railway station, in time for your train.', 570),
  ('Mangaluru Junction railway station drop', 'drive', 'Dakshina Kannada', 'Drop at Mangaluru Junction railway station, in time for your train.', 580),
  ('Murdeshwar railway station drop', 'drive', 'Uttara Kannada', 'Drop at Murdeshwar railway station, in time for your train.', 590),
  ('Gokarna Road railway station drop', 'drive', 'Uttara Kannada', 'Drop at Gokarna Road railway station, in time for your train.', 600),
  ('Hubballi railway station drop', 'drive', 'Dharwad', 'Drop at Hubballi railway station, in time for your train.', 610)
) as v(name, category, region, description, sort)
where not exists (select 1 from public.places p where lower(p.name) = lower(v.name));
