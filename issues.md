- déconnexion ne fonctionne pas
- détail d'un livre ne fonctionne pas
- secret en clair dans le code (ligne 7 users.js)
- secret JWT en clair dupliqué à 3 endroits (server.js, router/users.js, middlewares/auth.js) : mutualiser authenticateToken dans middlewares/auth.js et lire le secret depuis une variable d'environnement
- données initiales incohérentes (config/library.sql) : le livre 1 est au statut 'emprunté' sans emprunt correspondant dans la table emprunts, il ne peut être ni emprunté ni rendu

## Corrigé

- police Roboto (charte graphique) jamais chargée dans le client : tout s'affichait en Arial (corrigé avec @fontsource/roboto)
