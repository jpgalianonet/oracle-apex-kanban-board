# Changelog

## 1.1.0 (non testé dans une instance APEX)

Aucun attribut ni événement renommé.

- Après un échec réseau ou une réponse vide, la carte revient dans sa colonne d'origine, et le modèle garde le contenu de la carte (il recevait celui de la colonne entière).
- Le retour arrière restaure la position exacte, y compris après une remontée dans la même colonne ou quand plusieurs déplacements sont en attente.
- Les clés de carte et de groupe peuvent contenir des espaces et des caractères spéciaux.
- Le repli d'un groupe et le défilement automatique ne cumulent plus leurs écouteurs à chaque changement de page.
- Chaque tableau d'une page est initialisé séparément.
- Balise `<span>` du titre de carte avec lien correctement refermée.
- `plugin_files/` correspond de nouveau aux fichiers embarqués dans l'export SQL.
