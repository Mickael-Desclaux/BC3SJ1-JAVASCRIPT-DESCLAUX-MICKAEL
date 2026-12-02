## Sécurité

Classées par gravité. Chaque point : le problème, où il se trouve, et la correction proposée.

### Critique

- **Routes livres sans authentification** (`router/books.js`) : `POST`, `PUT` et `DELETE /api/books` sont ouvertes à tous, même sans être connecté. N'importe qui peut ajouter, modifier ou supprimer des livres, et changer leur `statut` sans passer par les emprunts. La suppression efface aussi l'historique des emprunts (`ON DELETE CASCADE`).
  → Ajouter `authenticateToken` et `isAdmin` sur ces trois routes.
- **Inscription en admin** (`router/users.js`, `POST /register`) : le `role` est lu dans le corps de la requête. `{"role": "admin"}` suffit pour créer un compte administrateur.
  → Ignorer `role` à l'inscription et toujours créer un compte `utilisateur`.
- **Modification de n'importe quel compte** (`router/users.js`, `PUT /:id`) : tout utilisateur connecté peut modifier n'importe quel compte, y compris le sien pour se donner le rôle `admin`.
  → N'autoriser que son propre id (`req.user.id`) ou un admin, et ne laisser que les admins changer le `role`.
- **Secret JWT en clair et faible** (`server.js`, `router/users.js`, `middlewares/auth.js`) : `"HelloThereImObiWan"` est copié à 3 endroits et versionné dans git. Quiconque a accès au dépôt peut fabriquer un token admin valide.
  → Lire un secret long et aléatoire dans une variable d'environnement, changer de secret, et mutualiser `authenticateToken` dans `middlewares/auth.js`.

### Haute

- **Lecture des comptes et des hash de mots de passe** (`router/users.js`, `GET /:id`) : tout utilisateur connecté peut lire n'importe quel compte, avec le hash bcrypt du mot de passe (`SELECT *`). `GET /api/users` (admin) renvoie aussi les hash.
  → Limiter `GET /:id` à soi-même ou à un admin, et ne jamais sélectionner `mot_de_passe`.
- **Plantage du serveur à la demande (DoS)** : plusieurs requêtes font tomber le processus Node, qui ne redémarre pas sans nodemon.
  - `POST /api/users/register` sans `password` : `bcrypt.hash(undefined)` rejette dans un handler `async`. Express 4 ne capture pas l'erreur et Node arrête le processus. Vérifié sur Node 24. Accessible sans être connecté.
  - `POST /api/users/login` avec un email existant et sans `password` : même cause, avec `bcrypt.compare`.
  - `POST /api/books` provoquant une erreur SQL (ex. ISBN de plus de 13 caractères) : la faute de frappe `res.staus` lève un `TypeError` dans le callback MySQL. Accessible sans être connecté.
  - Tous les `if (err) throw err` dans les callbacks MySQL (`books.js`, `users.js`, `/api/statistics`) : n'importe quelle erreur SQL arrête le serveur.
    → Valider les entrées, répondre `500` au lieu de `throw`, et entourer les handlers `async` d'un `try/catch` (comme `router/loan.js`).
- **Identifiants MySQL dans le dépôt** (`services/database.js`, `config/library.sql`) : le mot de passe de `libr` est en clair. Le script crée ce compte pour `'%'` (connexion depuis n'importe quelle machine) avec `ALL PRIVILEGES ... WITH GRANT OPTION`.
  → Lire les identifiants dans des variables d'environnement, changer le mot de passe, limiter l'hôte (`localhost`), et retirer `GRANT OPTION`.
- **Comptes de démo au mot de passe connu** (`README.md`, `config/library.sql`) : `john@smith.com` (admin) et `marc@lord.com` ont le mot de passe `azerty`, publié dans le README. Un déploiement avec ces données de départ donne un accès admin à tout le monde.
  → Ne pas importer ces comptes en production, ou leur imposer un changement de mot de passe.
- **Dépendances vulnérables** (`npm audit`) :
  - back : `tar` (critique, via `bcrypt` → `@mapbox/node-pre-gyp`, au moment de l'installation), `minimatch` et `nodemon` (modérées) ;
  - client : `react-router` / `react-router-dom` (haute, open redirect via `<Link>` / `useNavigate`).
    → Lancer `npm audit fix` et mettre à jour `react-router-dom`, en vérifiant ce qui casse.

### Moyenne

- **Route de test exposée** (`router/users.js`, `GET /pass/:pass`) : elle hache n'importe quel mot de passe passé dans l'URL, donc écrit dans les logs et l'historique. Elle est accessible sans être connecté, et chaque appel coûte un calcul bcrypt (vecteur de DoS).
  → Supprimer la route.
- **Connexion : force brute et énumération** (`POST /api/users/login`) : aucune limite de tentatives. Les messages « Utilisateur non trouvé » et « Mot de passe incorrect » révèlent quels emails ont un compte.
  → Limiter les tentatives (ex. `express-rate-limit`) et renvoyer un message unique « Identifiants invalides ».
- **Inscription sans validation** (`POST /register`) : pas de format d'email, pas de règle sur le mot de passe, emails en double acceptés (pas d'index `UNIQUE`).
  → Valider les champs, imposer une longueur minimale au mot de passe, et ajouter `UNIQUE (email)`.
- **Token JWT exposé au JavaScript** (`POST /login`) : le cookie est `httpOnly`, mais le token est aussi renvoyé dans le JSON (`res.json({ token })`), ce qui annule l'intérêt du `httpOnly`. Le cookie est aussi `secure: false`, sans durée explicite.
  → Ne pas renvoyer le token dans le corps, passer `secure: true` en production, et donner au cookie la durée du token (`maxAge` 2 h).
- **Déconnexion qui ne déconnecte pas** (`server.js`, `POST /api/logout`) : `req.session` n'existe pas (pas de `express-session`), la route renvoie une erreur 500 et le cookie `token` n'est jamais supprimé. La session reste valide 2 h, par exemple sur un ordinateur partagé.
  → Remplacer par `res.clearCookie('token')`.

### Basse

- **Statistiques publiques** (`GET /api/statistics`) : le nombre d'utilisateurs est visible sans être connecté.
  → Réserver la route aux admins si ce n'est pas voulu.
- **Pas d'en-têtes de sécurité** : pas de `helmet`, et `X-Powered-By: Express` révèle la technologie.
  → Ajouter `helmet()`.
- **Rôle figé dans le token** : le rôle et l'existence du compte sont lus dans le JWT pendant 2 h. Un compte supprimé ou rétrogradé garde ses droits jusqu'à l'expiration du token.
  → Recharger l'utilisateur en base pour les routes sensibles, ou raccourcir la durée du token.
