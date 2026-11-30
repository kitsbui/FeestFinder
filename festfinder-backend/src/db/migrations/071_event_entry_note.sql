-- How to get in to the venue (the organiser's request, 2026-11-30): the floor, the gate or the entrance,
-- one line of text, 200 characters at most, shown under the venue's name on the event page. Empty (null)
-- means none is given. The address and the pin (lat, lng) are the event's own columns already.
alter table events add column if not exists entry_note text constraint events_entry_note_len check (char_length(entry_note) <= 200);
