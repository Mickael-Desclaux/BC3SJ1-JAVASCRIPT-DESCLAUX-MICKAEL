## Ajout de la table d'emprunts => OK

- id_emprunt INT
- id_utilisateur INT
- id_livre INT
- date_emprunt DATE
- date_retour_prevue DATE
- date_retour_effective DATE

### Descriptions:

id_emprunt : Chaque emprunt a un ID unique.
id_utilisateur : Référence à l'ID de l'utilisateur emprunteur.
id_livre : Référence à l'ID du livre emprunté.
date_emprunt : Date de début de l'emprunt.
date_retour_prevue : Date prévue de retour du livre.
date_retour_effective : Date de retour effective

### Logique

- Emprunt d’un livre :
  - Les utilisateurs authentifiés peuvent emprunter un livre disponible en
    spécifiant la date de retour prévue. OK côté back, front à faire
  - Chaque emprunt est limité à 30 jours. OK côté back, front à faire
  - Un message apparaît sur le compte de l’utilisateur si l'emprunt dépasse 30 jours.

- Retour d’un livre:
  - Les utilisateurs peuvent à tout moment déclarer le retour d’un livre. OK côté back, front à faire

- Visualisation des emprunts :
  - Les utilisateurs peuvent visualiser leurs emprunts. Ok côté back, front à faire
