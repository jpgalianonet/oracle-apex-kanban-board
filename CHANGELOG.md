# Changelog

## 1.2.0

Importé et exécuté dans APEX 26.2.0 (base Oracle 26ai Free, pas 19c), y compris en mise à niveau depuis la 1.1.1.

- Nouvel attribut « Columns (JSON) » : le nombre, l'ordre, le texte, la couleur et l'icône des colonnes viennent d'un JSON, saisi ou fourni par un item (`&P1_COLONNES.`).
- Les attributs Status1 à Status10 restent valables quand ce JSON est vide. Sinon ils sont masqués dans Page Designer et ignorés.
- `kanban.setColumns('region_static_id', json)` change les colonnes sans recharger la page.
- Au-delà de la largeur disponible, le tableau défile horizontalement, y compris pendant un glisser.
- Un JSON inutilisable affiche un message. Un avertissement de débogage signale les colonnes ignorées et les cartes dont le statut n'a pas de colonne.

## 1.1.1

Importé et exécuté dans APEX 26.2.0 (base Oracle 26ai Free 23.26, pas 19c).

- Corrige une régression de la 1.1.0 : après un refus, la carte apparaissait en double, dans sa colonne d'origine et dans la colonne cible.
- Le modèle de la région est relu à chaque usage, car APEX peut le remplacer. Une région vide au chargement fonctionne après un rafraîchissement.
- Un modèle rendu modifiable par APEX garde son état et ses modifications en attente.
- Une erreur du modèle n'empêche plus l'envoi du déplacement au serveur.

## 1.1.0 (remplacée par la 1.1.1)

Aucun attribut ni événement renommé.

- Après un échec réseau ou une réponse vide, la carte revient dans sa colonne d'origine, et le modèle garde le contenu de la carte (il recevait celui de la colonne entière).
- Le retour arrière restaure la position exacte, y compris après une remontée dans la même colonne ou quand plusieurs déplacements sont en attente.
- Les clés de carte et de groupe peuvent contenir des espaces et des caractères spéciaux.
- Le repli d'un groupe et le défilement automatique ne cumulent plus leurs écouteurs à chaque changement de page.
- Chaque tableau d'une page est initialisé séparément.
- Balise `<span>` du titre de carte avec lien correctement refermée.
- `plugin_files/` correspond de nouveau aux fichiers embarqués dans l'export SQL.
