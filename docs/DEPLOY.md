# Déployer eadroma.dev

> Rédigé par DevOps. Ce guide liste, dans l'ordre, ce que seul le propriétaire peut faire : projet Vercel, secrets, Discord, domaines.
> Toutes les valeurs montrées sont factices (`<owner>`, `<private-repo>`, `100000000000000001`…). Les vraies valeurs se saisissent **dans Vercel uniquement** : jamais dans le dépôt, un ticket, une capture ou un message.

Durée : environ 45 minutes. Il faut un accès au compte Vercel `eadromas-projects`, au portail développeur Discord et aux réglages GitHub.

**Ordre général :**

1. Projet Vercel et variables, puis validation de la V1 sur la preview (étapes 1 à 4). Rien de public ne change.
2. **Bascule** du domaine (étape 5) : faite par le propriétaire, une fois la V1 validée. C'est le seul moment visible du public.
3. Vérifications (étapes 6 et 7).

`portfolio.eadroma.dev` ne change à aucun moment.

---

## 1. Projet Vercel

1. Vercel, équipe **eadromas-projects**, **Add New…**, **Project**, importe le dépôt `eadroma-dev`.
2. Réglages détectés à garder : **Framework Preset** Vite, **Build Command** `npm run build`, **Output Directory** `dist`. La version de Node vient de `package.json` (`engines`, 22.x) : ne la force pas ailleurs.
3. Ne lance pas encore le déploiement de production si l'écran le propose. Va d'abord saisir les variables (étape 2). Un déploiement sans variables fonctionne quand même : la connexion est désactivée et les dépôts s'affichent sans état.
4. **Settings**, **Deployment Protection** : garde **Vercel Authentication** sur les previews (réglage par défaut). La preview n'est alors visible que par toi.
5. **Settings**, **Git** : garde **Git Fork Protection** activée. N'autorise jamais le déploiement d'une PR externe sans avoir lu son code : une preview tourne avec les variables de l'environnement Preview.
6. Option plus stricte : ne donne à l'environnement **Preview** ni `OWNER_REPOS` ni le jeton privé (`OWNER_GITHUB_TOKEN`, cas B), et teste la vue privée seulement en production (étape 7). Dans le cas A, il n'y a qu'un seul jeton, et il a accès aux dépôts privés : retirer `OWNER_REPOS` de Preview ne suffit donc pas. Preview doit alors recevoir un `GITHUB_TOKEN` distinct, limité aux dépôts publics affichés et sans **Dependabot alerts**, ou aucun jeton.

---

## 2. Jeton GitHub

Le code n'a qu'un endroit qui choisit le jeton des appels privés : `ownerToken()` dans `api/_lib/github.ts`. Aujourd'hui, il renvoie `GITHUB_TOKEN`, comme les appels publics.

### 2.1 Décision ouverte : un jeton ou deux ?

C'est au propriétaire de choisir. Les deux marchent.

|                                              | **A. Un seul jeton** (`GITHUB_TOKEN`, code actuel)                          | **B. Deux jetons** (`GITHUB_TOKEN` + `OWNER_GITHUB_TOKEN`)                                                                   |
| -------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Utilisé par                                  | `api/status` (public, mis en cache) et `api/owner` (privé, après connexion) | `GITHUB_TOKEN` : seulement `api/status`. `OWNER_GITHUB_TOKEN` : seulement `api/owner`                                        |
| Accès du jeton public                        | dépôts affichés **et** dépôts privés de `OWNER_REPOS`                       | dépôts publics affichés seulement                                                                                            |
| Si `api/status` a un bug ou si le jeton fuit | les dépôts privés sont lisibles avec ce jeton                               | les dépôts privés restent hors d'atteinte                                                                                    |
| Changement de code                           | aucun                                                                       | `ownerToken()` lit `OWNER_GITHUB_TOKEN`, sans retomber sur `GITHUB_TOKEN`. Ajout de `.env.example`, d'un test et de ce guide |
| Entretien                                    | un jeton à renouveler                                                       | deux jetons, deux dates d'expiration                                                                                         |

Avis DevOps, pour éclairer le choix sans le trancher : B sépare mieux la partie publique, mise en cache et appelée par tout le monde, de la partie privée, et le changement est petit. A est plus simple tant que `OWNER_REPOS` est vide ou ne contient rien de sensible.

### 2.2 Créer le jeton (cas A)

1. GitHub, **Settings**, **Developer settings**, **Personal access tokens**, **Fine-grained tokens**, **Generate new token**.
2. **Token name** : `eadroma-dev`. **Description** : « tableau de bord eadroma.dev, lecture seule ».
3. **Expiration** : une date, par exemple dans 90 jours. Note-la dans ton agenda. À l'expiration, les dépôts s'affichent sans état et la vue privée échoue (journal Vercel) : crée un nouveau jeton, remplace la variable (étape 2.4), puis redéploie.
4. **Resource owner** : ton compte.
5. **Repository access** : **Only select repositories**. Coche les dépôts publics affichés (`src/config/repos.ts`) **et** chaque dépôt de `OWNER_REPOS`, privés compris.
6. **Permissions**, **Repository permissions**, toutes en **Read-only**, aucune en écriture :

   | Permission        | Pourquoi                                                                        |
   | ----------------- | ------------------------------------------------------------------------------- |
   | Metadata          | obligatoire, ajoutée d'office                                                   |
   | Contents          | branche par défaut et dernier commit, à n'ajouter que si besoin (voir plus bas) |
   | Pull requests     | nombre de PR ouvertes                                                           |
   | Checks            | état de la CI (`statusCheckRollup`)                                             |
   | Commit statuses   | état de la CI (statuts classiques)                                              |
   | Dependabot alerts | alertes ouvertes, vue privée                                                    |

   Deux points à vérifier à la création du jeton :
   - Essaie d'abord **sans Contents** : **Metadata** suffit peut-être pour lire la branche par défaut (`defaultBranchRef`) et la date du dernier commit (`committedDate`). Les dépôts publics restent lisibles sans Contents : fais donc le test dans la vue privée. Si la vue privée affiche « Dépôts suivis incomplets », vérifie la sélection des dépôts (**Repository access**), puis ajoute **Contents**.
   - La permission **Checks** n'existe peut-être pas pour les jetons fine-grained. Dans ce cas, **Commit statuses** suffit.

7. **Generate token**, copie-le dans ton gestionnaire de mots de passe. C'est `GITHUB_TOKEN`.

### 2.3 Cas B : deux jetons

À faire seulement si le propriétaire choisit B **et** que le changement de `ownerToken()` est fusionné.

- `GITHUB_TOKEN` : même procédure, mais **Repository access** limité aux dépôts publics affichés, et sans **Dependabot alerts**.
- `OWNER_GITHUB_TOKEN` : **Only select repositories** avec les dépôts publics affichés **et** ceux de `OWNER_REPOS`. Il lui faut les mêmes permissions que dans le tableau ci-dessus, car les alertes Dependabot sont lues sur les deux listes. Il a sa propre date d'expiration.

### 2.4 Si un jeton fuit

**Fine-grained tokens**, ouvre-le, **Delete**. Crée-en un autre, remplace la variable dans Vercel, puis redéploie (**Deployments**, dernier déploiement, **Redeploy**). Une variable modifiée ne s'applique qu'aux nouveaux déploiements.

---

## 3. Discord : application et URL de redirection

Les deux étapes se font dans <https://discord.com/developers/applications>.

1. Crée une application dédiée, par exemple « eadroma.dev ». Ne réutilise pas celle du bot ni celle du portfolio : chaque site a son propre secret.
2. Onglet **OAuth2** :
   - **Client ID** : c'est `DISCORD_CLIENT_ID`.
   - **Client Secret**, **Reset Secret**, copie-le dans ton gestionnaire de mots de passe : c'est `DISCORD_CLIENT_SECRET`.
   - **Redirects**, **Add Redirect** : ajoute `https://eadroma.dev/api/auth/callback`. **Save Changes**.
   - Pour tester sur la preview avant la bascule, ajoute aussi l'adresse **de branche** de la preview, qui reste stable d'un commit à l'autre : `https://eadroma-dev-git-<branche>-eadromas-projects.vercel.app/api/auth/callback`. Vercel la montre sur la page du déploiement, sous **Domains**. Discord exige une correspondance exacte : l'adresse d'un seul commit (`eadroma-dev-<hash>-…`) changerait à chaque push.
3. Il n'y a pas de bot à créer : la connexion ne demande que la portée `identify`.

L'URL de redirection n'est pas une variable. Le code la construit à partir de l'adresse de la requête (`/api/auth/callback` sur le domaine courant). C'est pour cela que chaque domaine de test doit être enregistré dans Discord.

Ton id Discord : **Paramètres utilisateur**, **Avancés**, **Mode développeur**, puis clic droit sur ton nom, **Copier l'identifiant utilisateur**. C'est `OWNER_DISCORD_ID`. Seul ce compte obtient une session.

---

## 4. Variables d'environnement Vercel

Projet `eadroma-dev`, **Settings**, **Environment Variables**. Aucune ne commence par `VITE_` : elles restent côté serveur, hors du bundle.

| Variable                | Valeur (factice ici)                          | Environnements                                            | Note                                                                                             |
| ----------------------- | --------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GITHUB_TOKEN`          | jeton de l'étape 2                            | Production, Preview                                       | **Sensitive**                                                                                    |
| `OWNER_GITHUB_TOKEN`    | seulement dans le cas B                       | Production, Preview                                       | **Sensitive**                                                                                    |
| `DISCORD_CLIENT_ID`     | `100000000000000001`                          | Production, Preview                                       |                                                                                                  |
| `DISCORD_CLIENT_SECRET` | secret de l'étape 3                           | Production, Preview                                       | **Sensitive**                                                                                    |
| `SESSION_SECRET`        | voir ci-dessous                               | **une valeur différente** pour Production et pour Preview | **Sensitive**                                                                                    |
| `OWNER_DISCORD_ID`      | `100000000000000002`                          | Production, Preview                                       |                                                                                                  |
| `OWNER_REPOS`           | `<owner>/<private-repo>,<owner>/<other-repo>` | Production, Preview                                       | `owner/name` séparés par des virgules, 20 au plus ; les espaces autour des virgules sont ignorés |

**`SESSION_SECRET`** : 32 caractères ou plus. En dessous, il est traité comme absent et la connexion reste désactivée, sans erreur visible : le bouton renvoie vers l'échec de connexion. Génère-le sur ton ordinateur, puis colle-le directement dans Vercel :

```sh
node -e "console.log(crypto.randomBytes(32).toString('base64url'))"   # 43 caractères
```

Changer `SESSION_SECRET` déconnecte toutes les sessions en cours. C'est la manière de forcer une déconnexion si besoin.

Après la saisie : **Deployments**, dernier déploiement de preview, **Redeploy**. Les variables ne s'appliquent qu'aux nouveaux déploiements.

**Valider la V1 sur la preview** (adresse de branche, connecté à Vercel) :

- la page s'affiche, les cartes et le tableau des dépôts ont un état ;
- sauf si tu as pris l'option stricte de l'étape 1 : **Connexion** (en haut à droite ; **Sign in** en anglais) : Discord renvoie sur la preview et la vue privée apparaît (alertes Dependabot, dépôts de `OWNER_REPOS`) ;
- menu du compte (la pastille à ton initiale, en haut à droite), **Déconnexion** (**Sign out**) : la vue privée disparaît.

La connexion demande `prompt=none` : si tu as déjà autorisé l'application, Discord revient sans afficher son écran. La première fois, ou si Discord refuse de sauter l'écran, il peut l'afficher ou renvoyer une erreur. Note ce que tu vois : ce comportement n'a pas encore été vérifié en vrai.

---

## 5. Bascule des domaines (propriétaire, après validation de la V1)

Aujourd'hui, `eadroma.dev` répond 307 vers `portfolio.eadroma.dev`. Cette redirection est réglée dans **Settings**, **Domains** du projet Vercel du portfolio. Le domaine et ses nameservers sont chez Vercel : aucun enregistrement DNS n'est à créer à la main.

### 5.1 eadroma.dev

1. Projet **du portfolio**, **Settings**, **Domains** : sur la ligne `eadroma.dev` (celle qui redirige), **Edit** puis **Remove**. **Ne touche pas à `portfolio.eadroma.dev`.** S'il y a une ligne `www.eadroma.dev`, note ce qu'elle fait avant de la toucher.
2. Tout de suite après, projet **eadroma-dev**, **Settings**, **Domains**, **Add Domain** : `eadroma.dev`, **sans** redirection, rattaché à **Production**.
3. Entre les deux étapes, `eadroma.dev` peut répondre 404 pendant quelques secondes à quelques minutes. Le certificat est en principe déjà là (même équipe, domaine géré par Vercel).

### 5.2 status.eadroma.dev → eadroma.dev en 308

Choix de DevOps : la règle par hôte dans `vercel.json`, livrée dans la même PR que ce guide. Elle est versionnée, relue en PR, peut être testée dans `vercel.test.ts`, et survit à une recréation du projet. La redirection réglée dans le tableau de bord Vercel marche aussi, mais elle n'est visible nulle part dans le dépôt.

Règle, à ajouter en haut de `vercel.json` (les `redirects` passent avant les `rewrites`) :

```json
"redirects": [
  {
    "source": "/:path*",
    "has": [{ "type": "host", "value": "status.eadroma.dev" }],
    "destination": "https://eadroma.dev/:path*",
    "permanent": true
  }
]
```

`permanent: true` donne un 308. Le chemin est gardé : `status.eadroma.dev/x` → `eadroma.dev/x`. La règle n'agit que sur cet hôte : la preview et `eadroma.dev` ne sont pas touchés.

Puis, projet **eadroma-dev**, **Settings**, **Domains**, **Add Domain** : `status.eadroma.dev`, rattaché à **Production**, **sans** redirection dans le tableau de bord. C'est `vercel.json` qui redirige.

Variante sans code, si le propriétaire préfère : **Add Domain** `status.eadroma.dev`, puis **Redirect to** `eadroma.dev`, code **308 Permanent Redirect**. Dans ce cas, pas de règle dans `vercel.json`, et ce guide doit le dire.

### 5.3 Discord

Si ce n'est pas déjà fait à l'étape 3 : `https://eadroma.dev/api/auth/callback` doit figurer dans **OAuth2**, **Redirects**. Une fois la bascule vérifiée, retire l'adresse de branche de la preview si tu ne t'en sers plus.

---

## 6. Vérifier avec `curl`

Depuis n'importe quel terminal. Les en-têtes attendus viennent de `vercel.json` et du code des fonctions. Les routes `api/` ne répondent qu'à `GET` : pour elles, `curl -s -o /dev/null -D -` fait un vrai `GET` et n'affiche que les en-têtes, là où `curl -I` enverrait un `HEAD`. Les pages statiques gardent `curl -sI`.

```sh
curl -sI https://eadroma.dev/ | grep -iE '^(HTTP|content-security-policy|x-content-type-options|referrer-policy|permissions-policy|strict-transport-security)'
```

Attendu : `HTTP/2 200`, une CSP qui commence par `default-src 'self'`, `x-content-type-options: nosniff`, `referrer-policy: strict-origin-when-cross-origin`, `permissions-policy: camera=(), microphone=(), geolocation=()`, et `strict-transport-security` (ajouté par Vercel).

```sh
curl -s -o /dev/null -D - https://eadroma.dev/api/status | grep -iE '^(HTTP|cache-control|x-vercel-cache)'
```

Attendu : `HTTP/2 200`, puis `x-vercel-cache: MISS` (ou `STALE`) au premier appel et `x-vercel-cache: HIT` à l'appel suivant, dans les 5 minutes : c'est ce qui prouve que le cache CDN fonctionne. Le code envoie `Cache-Control: public, s-maxage=300, stale-while-revalidate=600`, mais le `cache-control` vu par le client peut différer : Vercel peut retirer `s-maxage` et `stale-while-revalidate`, qui ne servent qu'à son CDN. Ne t'appuie donc pas sur cet en-tête ici.

```sh
curl -s -o /dev/null -D - https://eadroma.dev/api/owner | grep -iE '^(HTTP|cache-control)'
curl -s -o /dev/null -D - https://eadroma.dev/api/me    | grep -iE '^(HTTP|cache-control)'
```

Attendu, sans cookie : `HTTP/2 401` et `cache-control: private, no-store` pour les deux. Si `OWNER_DISCORD_ID` manque ou si `SESSION_SECRET` fait moins de 32 caractères, c'est `HTTP/2 500` (`notConfigured`), toujours en `private, no-store`. Un `DISCORD_CLIENT_ID` ou `DISCORD_CLIENT_SECRET` manquant ne change pas cette réponse (401) : il se voit à la connexion, voir le tableau **Dépannage**. **Jamais** `public` ni `x-vercel-cache: HIT` : sinon, des données privées pourraient être servies à tout le monde.

```sh
curl -sI https://eadroma.dev/assets/inexistant.js | grep -iE '^HTTP'
```

Attendu : `HTTP/2 404`, et non une page HTML mise en cache un an.

```sh
curl -sI https://status.eadroma.dev/x | grep -iE '^(HTTP|location)'
```

Attendu : `HTTP/2 308` et `location: https://eadroma.dev/x`.

```sh
curl -sI https://portfolio.eadroma.dev/ | grep -iE '^HTTP'
```

Attendu : `HTTP/2 200`, inchangé.

CSP en vrai : ouvre `https://eadroma.dev` dans le navigateur, puis la console (F12). Aucune ligne `Refused to …` ne doit apparaître. Le script de thème de `index.html` est autorisé par son hash. S'il est bloqué, le hash de `vercel.json` ne correspond plus.

---

## 7. Vérifier la connexion en production

1. Ouvre `https://eadroma.dev` dans une fenêtre normale, **Connexion**.
2. Discord revient sur `https://eadroma.dev`. Avec `prompt=none`, il ne doit pas afficher d'écran si l'application est déjà autorisée. Note ce qui se passe à la première connexion.
3. La vue privée s'affiche. Dans les outils du navigateur (**Application**, **Cookies**), le cookie `__Host-owner_session` est `HttpOnly`, `Secure` et `SameSite=Strict`.
4. Une fenêtre privée, non connectée, ne voit pas la vue privée.
5. Menu du compte (la pastille à ton initiale), **Déconnexion** : le cookie disparaît.

---

## Retour arrière

- **eadroma.dev ne répond plus correctement après la bascule :** projet **eadroma-dev**, **Domains**, retire `eadroma.dev`. Puis projet du portfolio, **Add Domain** `eadroma.dev` avec **Redirect to** `portfolio.eadroma.dev` en **307**, comme aujourd'hui.
- **Mauvais déploiement :** **Deployments**, déploiement précédent, **Promote to Production** (ou **Instant Rollback**).

## Dépannage

| Symptôme                                                                                         | Cause probable                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Connexion** renvoie tout de suite vers l'échec de connexion (« La connexion n’a pas abouti. ») | une des variables `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `OWNER_DISCORD_ID` manque, ou `SESSION_SECRET` fait moins de 32 caractères (journal Vercel : `auth/login: sign-in is not configured`) |
| Discord affiche « redirect_uri invalide »                                                        | l'adresse exacte `https://<domaine>/api/auth/callback` n'est pas dans **OAuth2**, **Redirects**                                                                                                       |
| Retour de Discord sur « La connexion n’a pas abouti. », sans session                             | `OWNER_DISCORD_ID` ne correspond pas au compte utilisé (journal Vercel : `auth/callback: not the owner`)                                                                                              |
| Dépôts sans état, vue privée en erreur                                                           | `GITHUB_TOKEN` absent, expiré, ou sans accès au dépôt (étape 2)                                                                                                                                       |
| État de CI absent ou partiel pour un dépôt privé qui tourne sur Actions                          | jeton sans **Checks** (permission peut-être absente des jetons fine-grained, étape 2.2) : seuls les statuts classiques sont lus. Non vérifié                                                          |
| Une entrée de `OWNER_REPOS` est ignorée                                                          | format invalide (pas `owner/name`), doublon, ou au-delà de la 20e (le journal `owner: ignored OWNER_REPOS entry #n` donne sa position et la raison, sans la valeur)                                   |
| `status.eadroma.dev` affiche le site au lieu de rediriger                                        | la règle `redirects` n'est pas dans le déploiement de production, ou l'hôte est mal écrit                                                                                                             |
| `eadroma.dev` redirige encore vers le portfolio                                                  | le domaine est toujours rattaché au projet du portfolio (étape 5.1)                                                                                                                                   |
| Variable modifiée sans effet                                                                     | elle ne s'applique qu'aux nouveaux déploiements : **Redeploy**                                                                                                                                        |
