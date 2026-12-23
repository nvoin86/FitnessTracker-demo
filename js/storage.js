(function () {
  "use strict";

  const STORAGE_KEY = "fitnessTrackerDemoData";
  const LEGACY_STORAGE_KEY = "fitnessTrackerData";

  function read(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      throw new Error("Браузер не разрешил доступ к локальному хранилищу.");
    }
  }

  function write(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      throw new Error("Не удалось сохранить данные. Проверьте настройки хранилища браузера.");
    }
  }

  function parse(data, description) {
    try {
      return JSON.parse(data);
    } catch {
      throw new Error(`Не удалось прочитать ${description}: данные повреждены.`);
    }
  }

  function load() {
    const savedState = read(STORAGE_KEY);
    if (savedState !== null) {
      const parsedState = parse(savedState, "демонстрационные данные");
      const state = FitnessDomain.upgradeData(parsedState);
      if (!FitnessDomain.isValidData(state)) {
        throw new Error("Демонстрационные данные повреждены. Они не были перезаписаны.");
      }
      if (state !== parsedState) write(state);
      return state;
    }

    const legacyData = read(LEGACY_STORAGE_KEY);
    const initialData = FitnessDomain.createInitialData(
      legacyData === null ? null : parse(legacyData, "данные счётчика тренировок")
    );
    write(initialData);
    return initialData;
  }

  function save(state) {
    if (!FitnessDomain.isValidData(state)) {
      throw new Error("Не удалось сохранить некорректное состояние приложения.");
    }
    write(state);
  }

  window.FitnessStorage = { load, save };
})();
