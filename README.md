# Soolatuul

Omaloodud kõrbestrateegia 2–4 mängijale ühe ekraani taga. Esimene prototüüp.

Mängimiseks ava `index.html` brauseris. Paigaldada pole midagi vaja.

- `engine.js`: reeglid ja mängu seis, ilma ekraanita. Kõik arvud on faili alguses `RULES` all.
- `index.html`: mängulaud, nupud, pildid ja reeglitekst.

Netimängu jaoks: seis ja käigud on tavaline JSON. `apply(seis, käik)` kontrollib käiku ja tagastab uue seisu, nii et sama fail saab töötada ka serveris. Käigud on `move`, `attack`, `recruit`, `post`, `march` ja `end`. Seisus olev `rng` määrab täringud, seega ei tohi server seda mängijatele saata.
