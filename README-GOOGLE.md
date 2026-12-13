# Shorts Autopilot — version Google (Apps Script)

Gratuit, tourne dans votre compte Google, même quand votre ordinateur est éteint. À installer depuis un ordinateur (l'éditeur Apps Script est impraticable sur téléphone). Le tableau de bord, lui, fonctionne sur mobile.

## Installation (10 min)
1. Ouvrez **script.google.com** → *Nouveau projet*, nommez-le « Shorts Autopilot ».
2. **Paramètres du projet** (roue dentée) → cochez *Afficher le fichier manifeste « appsscript.json »*. De retour dans l'éditeur, remplacez le contenu de `appsscript.json` par celui du fichier fourni.
3. Remplacez le contenu de `Code.gs` par celui du fichier fourni.
4. **+ à côté de Fichiers → HTML**, nommez-le exactement `Index`, collez le contenu de `Index.html`.
5. Vérifiez dans **Services** (+) que *YouTube Data API v3* figure bien (identifiant `YouTube`). Sinon : Ajouter.
6. **Déployer → Nouveau déploiement → Application Web** : *Exécuter en tant que : Moi* ; *Qui a accès : Moi uniquement*. Autorisez les droits (écran « Google n'a pas validé cette application » : *Paramètres avancés → Accéder à… (non sécurisé)* — normal pour votre propre script).
7. Ouvrez l'URL fournie (mettez-la en favori / ajoutez-la à l'écran d'accueil du téléphone).

## Mise en route (dans le tableau de bord)
1. Étape 1 : collez vos clés Blotato et Anthropic → *Enregistrer*, puis **Activer l'automatisation**.
2. Étape 2 : *Charger mes comptes Blotato*, choisissez YouTube et TikTok → *Enregistrer*.
3. *Tester : générer un script* (0 crédit Blotato). Relisez.
4. Mode **Live** quand vous êtes prêt. ⚠️ Passer en Live après l'heure de génération lance la vidéo du jour dans les 5 min.

Après toute modification du code : *Déployer → Gérer les déploiements → ✏️ → Version : Nouvelle version*.

## Différences avec la version Node
- Le rendu vidéo (plusieurs minutes) est suivi par un déclencheur toutes les 5 min : un script Apps Script s'arrête à 6 min.
- Commentaires YouTube : le service avancé YouTube utilise directement votre compte Google, pas de jeton OAuth à créer. Votre compte doit être propriétaire de la chaîne.
- Sécurité : seule l'adresse Google du propriétaire accède à la page (contrôle aussi côté serveur). Les clés sont dans les propriétés du script, jamais renvoyées à la page.
- Quotas des comptes Google gratuits (valeurs à vérifier dans la doc Google) : ~90 min/jour de déclencheurs, 20 000 appels réseau/jour — largement suffisant ici.
- Google Sites : vous pouvez y mettre un lien vers le tableau de bord, mais pas l'héberger (Sites ne fait tourner aucun code serveur).

## Limites
- TikTok : pas de réponses aux commentaires (aucune API accessible).
- Non testé dans l'environnement Google réel : `Code.gs` a été exécuté dans un simulateur (stockage, verrous, déclencheurs, Blotato/Claude/YouTube simulés). Si un message d'erreur apparaît au premier lancement, copiez-le-moi.
- Voix Blotato libellées en anglais : testez la narration française.
