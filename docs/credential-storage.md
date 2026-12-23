# Speicherung von Anmeldedaten

Passwörter, Verschlüsselungsschlüssel und geheime Zugriffsschlüssel werden nur in Umgebungsvariablen des jeweiligen Systems gespeichert. Sie stehen nicht im Quellcode, nicht in einem öffentlichen Repository und nicht in Nachrichten an Dritte. Weitergabe erfolgt nur an die Person, die den jeweiligen Zugang für ihre Aufgabe braucht.

Die Namen der Variablen stehen in `.env.example`. Die Werte selbst stehen nur in der lokalen Datei `.env.local` und in den Variablen von Railway. Beide Dateien mit Werten sind von Git ausgeschlossen.
