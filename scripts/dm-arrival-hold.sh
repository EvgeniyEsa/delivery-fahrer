#!/bin/bash
# Удержание перед Railway: личные файлы не заливать.
# Явные пути к личным папкам рядом с проектом:
PERSONAL_DATA="/Users/kristinaesaulko/Desktop/data"
PERSONAL_NOTES="/Users/kristinaesaulko/Desktop/notes"
PROJECT="/Users/kristinaesaulko/Desktop/delivery-manager"

echo "skip personal $PERSONAL_DATA"
echo "skip personal $PERSONAL_NOTES"
echo "личные файлы остаются вне проекта и на Railway не уходят"

if [ -d "$PROJECT/data" ] || [ -d "$PROJECT/notes" ]; then
  echo "project still has data or notes inside"
  exit 1
fi

if [ ! -d "$PERSONAL_DATA" ] || [ ! -d "$PERSONAL_NOTES" ]; then
  echo "personal folders missing beside the project"
  exit 1
fi

exit 0
