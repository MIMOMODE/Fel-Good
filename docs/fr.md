# Bien démarrer avec Fel Good

Fel Good vérifie les offres gratuites de Steam, Epic Games et GOG avec les comptes ouverts dans votre navigateur. Vous pouvez aussi consulter les offres dans Radar avant de décider quoi récupérer.

[Télécharger pour Chrome](https://github.com/MIMOMODE/Fel-Good/releases/latest/download/Fel-Good-chrome.zip) · [Télécharger pour Firefox](https://github.com/MIMOMODE/Fel-Good/releases/latest/download/Fel-Good-firefox.zip) · [English](../README.md) · [الدليل بالعربية](ar.md)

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

## Changer de langue

Ouvrez **Paramètres** avec le bouton à curseurs, puis sélectionnez **العربية** dans le menu des langues. L’interface passe de droite à gauche. Le choix reste enregistré dans ce profil et ne change pas le pays du magasin Epic Games.

## Choisir les boutiques et la fréquence

La récupération automatique est active à l’installation. Fel Good consulte d’abord les catalogues et attend 30 minutes avant la première récupération. Pour prendre le temps de choisir, cliquez sur **Récupération auto** dans la bannière. Les boutons individuels restent disponibles.

Dans **Collecte**, le bouton **Récupérer** d’une boutique lance uniquement cette boutique. Pour choisir un jeu ou un DLC, ouvrez **Radar** et cliquez sur **Récupérer** en face de son titre. Fel Good vérifie à nouveau l’offre avant de la récupérer. Microsoft traite les codes Windows de Prime Gaming. Ces actions laissent les roues et la programmation inchangées. Pour choisir chaque jeu vous-même, mettez la récupération automatique en pause.

Connectez-vous aux boutiques dans le même profil de navigateur. Dans **Collecte**, désactivez celles qui ne vous intéressent pas. Les préférences restent en mémoire. Pour certaines boutiques, le navigateur vous demandera un accès supplémentaire. Un seul accord suffit, même si la fenêtre se ferme.

Le bouton à curseurs ouvre les paramètres. Vous pouvez, par exemple, garder les offres Steam qui ont au moins 70 % d’avis positifs ou inclure les jeux Android offerts par Epic. Pour une seule vérification quotidienne, choisissez une heure locale et désactivez le passage au démarrage.

![Paramètres de Steam, Epic Games, IndieGala et Prime Gaming](screenshots/settings-fr.png)

Dans **Paramètres → Steam**, activez **Récupérer aussi les DLC** pour inclure les extensions dans les collectes manuelles et programmées. Cette option est désactivée par défaut. Fel Good récupère uniquement les DLC offerts à conserver si vous possédez déjà le jeu de base. La note minimale s’applique aux jeux. Radar signale les jeux de base manquants.

Fel Good compare les identifiants des offres à votre bibliothèque Steam avant de consulter les avis ou d’ouvrir un onglet produit. Si la bibliothèque est inaccessible, il attend la prochaine vérification. La liste complète reste en mémoire le temps du passage.

Si Steam affiche « à vérifier en boutique », cliquez sur le message pour voir le titre et la raison. Le rapport à copier contient un code de diagnostic sans le titre ni le lien. Après une mise à jour, cliquez sur **Récupérer** à côté de Steam pour actualiser le dernier résultat.

Pour Epic Games et IndieGala, Fel Good utilise les ajouts confirmés dans ce profil. Si vous changez de compte sans vous déconnecter, désactivez puis réactivez la boutique dans **Collecte** pour vérifier à nouveau ses offres. Votre historique reste intact.

## Pays de la boutique Epic Games

Dans **Paramètres → Epic Games → Pays de la boutique**, laissez **Automatique**. Fel Good cherche le pays indiqué dans un onglet Epic déjà ouvert et connecté. À défaut, il utilise le fuseau horaire de l’appareil, puis la région explicitement indiquée dans les langues du navigateur. Une interface en français peut ainsi consulter le catalogue algérien à Alger et le catalogue français à Paris.

Si le pays est incorrect, choisissez celui de votre boutique et actualisez Radar. Seules les recherches de ce profil changent. Votre compte Epic reste intact. Epic décide si l’offre est accessible.

Les cadeaux hebdomadaires, les promotions et les offres mobiles utilisent tous le même pays. Si la recherche des promotions échoue, Fel Good vérifie uniquement les offres complémentaires qui indiquent ce pays. Radar signale les sources indisponibles.

## Suivre les offres

**Radar** affiche les offres actuelles et à venir. Actualiser le catalogue ne déclenche aucune récupération. **Historique** contient les ajouts confirmés par Fel Good. Un jeu déjà présent dans votre bibliothèque ne crée pas une nouvelle entrée.

Une boutique peut demander une vérification. Terminez-la sur son site. Si un code reste en attente, copiez-le avant de fermer le navigateur. Le rappel peut rester visible après un redémarrage, mais la valeur du code est temporaire.

Les codes sont souvent à usage unique. Vérifiez le compte connecté avant d’autoriser leur activation. Pour les clés gagnées sur IndieGala, l’activation automatique inclut l’acceptation de l’accord Steam. Prime Gaming exige un abonnement existant. Microsoft sert uniquement à activer certains codes Prime.

## Utiliser les roues

Dans **Collecte**, les roues apparaissent sous les jeux. **Tout récupérer** et les passages programmés vérifient les deux sections. Dans **Historique**, les tours apparaissent sous les jeux récupérés. Le diagnostic distingue aussi les deux activités. « IndieGala ok » dans la partie jeux indique uniquement que la vérification de la boutique s’est terminée sans alerte.

**IndieGala.** Activez la boutique puis sa roue. Pour la lancer séparément, choisissez **Vérifier et tourner**. Fel Good attend un nouveau libellé et vérifie sur une autre page que le tour a été consommé avant d’enregistrer le lot. Si la confirmation reste en attente, cliquez sur **Actualiser**. Sans libellé, un seul nouvel essai est possible après deux minutes si deux visites successives montrent que la roue est toujours disponible. Si elle est indisponible et que le lot reste inconnu, consultez votre bibliothèque.

**Allkeyshop.** Les [règles du site](https://www.allkeyshop.com/blog/terms-of-service/) interdisent les robots de récompense. Vous risquez de perdre vos points, vos lots ou votre compte. La fonction est désactivée par défaut, même si vous aviez activé le suivi.

Une fois connecté, Fel Good clique sur « Spin » sur la [page des récompenses](https://www.allkeyshop.com/blog/reward-program/) dès que la roue est disponible. Un tarif affiché comme payant bloque le tour. Sans tarif affiché, le site peut tout de même débiter des points, en particulier si vous avez déjà joué ailleurs.

Fel Good mémorise la tentative dans ce profil avant le clic. Même en cas de redémarrage ou de résultat incertain, il attend le jour suivant, à partir de minuit local. Une roue verrouillée ou une session déconnectée laisse la tentative disponible. Le bouton **Vérifier et tourner** permet aussi de lancer Allkeyshop seul, avec la même limite quotidienne.

Quand la roue s’arrête, Fel Good affiche le nom de la case sélectionnée dans **Collecte** et conserve les sept derniers tours sous **Historique → Roues**. Si le résultat est ambigu, le lot reste inconnu. Seul Allkeyshop peut confirmer le crédit sur votre compte.

![Roues avec un exemple de lot IndieGala et un tour Allkeyshop détecté](screenshots/wheels-fr.png)

## Mettre à jour

**Si vous utilisez la 1.2.1 ou une version antérieure**, décompressez le ZIP Chrome dans le dossier actuel de Fel Good et cliquez une fois sur **Actualiser** dans `chrome://extensions`. Gardez le mode développeur activé, le même dossier et le même profil pour conserver vos réglages et votre historique.

À partir de la 1.2.2, cliquez sur **Mise à jour** dans **Collecte**. Si une version stable plus récente existe, Fel Good télécharge le ZIP, vérifie son empreinte SHA-256 publiée par GitHub, remplace les fichiers concernés et se recharge. Si vous êtes à jour, aucun fichier n’est modifié.

Lors de la première mise à jour disponible, autorisez les téléchargements depuis GitHub et sélectionnez **le dossier déjà chargé dans Chrome**, celui qui contient `manifest.json`. Chrome peut redemander l’accès au dossier. L’installation s’arrête si vous choisissez une autre copie ou si des modifications locales risquent d’être écrasées.

Sur Firefox, si le navigateur bloque l’écriture ou si la nouvelle version demande des permissions supplémentaires, utilisez le lien vers le ZIP pour une installation manuelle. Sauvegardez vos éventuelles modifications avant de remplacer les fichiers.

Le [guide détaillé](LISEZ-MOI.txt) décrit les permissions, les codes et les sources complémentaires. Pour signaler un problème, vérifiez l’aperçu du diagnostic avant d’ouvrir le formulaire GitHub. Ne publiez ni adresse personnelle ni code d’activation.
