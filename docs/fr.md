# Bien démarrer avec Fel Good

Fel Good vérifie les offres gratuites de Steam, Epic Games et GOG avec les comptes ouverts dans votre navigateur. Vous pouvez aussi consulter les offres dans Radar avant de décider quoi récupérer.

[Télécharger pour Chrome](https://github.com/MIMOMODE/Fel-Good/releases/latest/download/Fel-Good-chrome.zip) · [Télécharger pour Firefox](https://github.com/MIMOMODE/Fel-Good/releases/latest/download/Fel-Good-firefox.zip) · [English](../README.md)

![Collecte avec trois boutiques actives et le prochain passage programmé](screenshots/collect-fr.png)

Les captures utilisent des données de démonstration.

## Installer dans Chrome

1. Téléchargez **Fel-Good-chrome.zip** et décompressez-le dans un dossier que vous garderez. Chrome continuera à lire les fichiers dans ce dossier.
2. Ouvrez `chrome://extensions` et activez **Mode développeur** en haut à droite.
3. Cliquez sur **Charger l’extension non empaquetée**. Sélectionnez le dossier dans lequel vous voyez directement le fichier `manifest.json`.
4. Dans le menu Extensions de Chrome, épinglez Fel Good pour retrouver le cadeau violet à côté de la barre d’adresse.

![Le mode développeur et le bouton de chargement dans Chromium](screenshots/install.png)

Chrome 116 ou une version plus récente est nécessaire. Si Chrome ne trouve pas le manifeste, vérifiez que vous avez extrait le ZIP et que vous avez ouvert le bon niveau de dossier.

## Essayer dans Firefox

Avec Firefox 142 ou plus récent, décompressez **Fel-Good-firefox.zip**. Ouvrez `about:debugging#/runtime/this-firefox`, cliquez sur **Charger un module complémentaire temporaire** et choisissez le fichier `manifest.json`. Cette version est non signée. Firefox retire le module temporaire à la fermeture du navigateur.

## Choisir les boutiques et la fréquence

La récupération automatique est active à l’installation. Fel Good consulte d’abord les catalogues et attend 30 minutes avant la première récupération. Pour prendre le temps de choisir, cliquez sur **Récupération auto** dans la bannière. Vous pourrez toujours utiliser **Récupérer** quand vous le souhaitez.

Connectez-vous aux boutiques dans le même profil de navigateur. Dans **Collecte**, désactivez celles qui ne vous intéressent pas. Les préférences restent en mémoire. Pour certaines boutiques, le navigateur vous demandera un accès supplémentaire. Un seul accord suffit, même si la fenêtre se ferme.

Le bouton à curseurs ouvre les paramètres. Vous pouvez, par exemple, garder les offres Steam qui ont au moins 70 % d’avis positifs ou inclure les jeux Android offerts par Epic. Pour une seule vérification quotidienne, choisissez une heure locale et désactivez le passage au démarrage.

![Paramètres de Steam, Epic Games, IndieGala et Prime Gaming](screenshots/settings-fr.png)

## Suivre les offres

**Radar** affiche les offres actuelles et à venir. Actualiser le catalogue ne déclenche aucune récupération. **Historique** contient les ajouts confirmés par Fel Good. Un jeu déjà présent dans votre bibliothèque ne crée pas une nouvelle entrée.

Une boutique peut demander une vérification. Terminez-la sur son site. Si un code reste en attente, copiez-le avant de fermer le navigateur. Le rappel peut rester visible après un redémarrage, mais la valeur du code est temporaire.

Les codes sont souvent à usage unique. Vérifiez le compte connecté avant d’autoriser leur activation. Pour les clés gagnées sur IndieGala, l’activation automatique inclut l’acceptation de l’accord Steam. Prime Gaming exige un abonnement existant. Microsoft sert uniquement à activer certains codes Prime.

## Utiliser les roues

Dans **Collecte**, ouvrez **Roues**. Pour IndieGala, activez la boutique et son option **Roue de la Fortune** dans les paramètres. **Vérifier et tourner** lance uniquement la roue et le traitement des lots selon vos réglages. Fel Good conserve les sept derniers lots confirmés. Si un résultat reste incertain, consultez votre compte et votre bibliothèque avant toute autre tentative.

Pour Allkeyshop, ouvrez la [roue officielle](https://www.allkeyshop.com/blog/reward-program/), tournez-la vous-même puis cliquez sur **Tour effectué**. Le rappel facultatif revient à minuit, heure locale. Ce repère est manuel. Fel Good ne consulte pas votre compte Allkeyshop et ne dépense aucun point.

![Roues avec un exemple de lot IndieGala et le rappel Allkeyshop](screenshots/wheels-fr.png)

## Mettre à jour

Dans **Collecte**, cliquez sur **Mise à jour**. Fel Good consulte la dernière version stable publiée sur GitHub. Si une version plus récente existe, téléchargez le ZIP proposé, remplacez les fichiers dans le dossier actuel, puis rechargez Fel Good. Gardez le même profil et le même dossier pour retrouver vos réglages et votre historique.

Le [guide détaillé](LISEZ-MOI.txt) décrit les permissions, les codes et les sources complémentaires. Pour signaler un problème, vérifiez l’aperçu du diagnostic avant d’ouvrir le formulaire GitHub. Ne publiez ni adresse personnelle ni code d’activation.
