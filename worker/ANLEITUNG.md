# Order-Vermittler für Melchior-Orders

hd2clans.com liefert über seinen alten Endpunkt keine Order-Daten mehr. Der Worker liest stattdessen die öffentliche Order-Seite (`hd2clans.com/operation/<CODE>`) und gibt dem Overlay die Werte als JSON. Das ist kostenlos und braucht keinen eigenen Server.

## Einrichten (einmalig, ca. 10 Minuten)

1. Auf https://dash.cloudflare.com ein kostenloses Konto anlegen und einloggen.
2. Links **Compute (Workers) → Workers & Pages** öffnen, dann **Erstellen → Worker → „Hello World"** wählen.
3. Einen Namen vergeben, z. B. `hd2-orders`, und auf **Bereitstellen** klicken.
4. **Code bearbeiten** öffnen, den Inhalt komplett durch `hd2clans-worker.js` ersetzen und dann auf **Bereitstellen** klicken.
5. Die Adresse kopieren, z. B. `https://hd2-orders.dein-name.workers.dev`.
6. Zum Testen im Browser `https://hd2-orders.dein-name.workers.dev/op/C2591` aufrufen. Es sollte JSON mit `"available": true` erscheinen.

## Im Overlay eintragen

1. Den Konfigurator öffnen und unter „Order-Vermittler für Melchior-Orders" die Adresse eintragen.
2. Die Orders-Datei speichern. Die Adresse landet dann als `"opapi"` in `orders.json`, und der Link beim Streamer muss nicht geändert werden.

## Gut zu wissen

- Jede Order wird höchstens einmal pro Minute bei hd2clans.com abgefragt. Das kostenlose Worker-Kontingent (100.000 Aufrufe am Tag) reicht locker.
- Die Clan-Platzierung basiert auf den stündlichen Werten von hd2clans. Die Summen oben sind aktuell.
- Die Restzeit liest hd2clans nur auf die Stunde genau aus, daher kann der Countdown leicht springen.
- Wenn hd2clans das Seitenlayout ändert, muss der Worker angepasst werden. Das Overlay zeigt dann eine Fehlermeldung statt falscher Zahlen.
- Steht beim Test „blockiert den Abruf (Cloudflare-Prüfung)", lässt hd2clans den Worker nicht durch. Dann hilft nur eine offizielle Freigabe durch hd2clans.
