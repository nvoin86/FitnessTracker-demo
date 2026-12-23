(function () {
  "use strict";

  const PACKAGE_SIZE = 10;
  const WORK_START_TIME = "07:00";
  const WORK_END_TIME = "23:00";
  const WORKOUT_DURATION_MINUTES = 60;
  const BOOKING_STATUSES = ["pending", "confirmed", "rejected", "completed", "cancelled"];

  function timeToMinutes(time) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
    return match ? Number(match[1]) * 60 + Number(match[2]) : null;
  }

  function minutesToTime(minutes) {
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }

  function generateTimeSlots() {
    const startMinutes = timeToMinutes(WORK_START_TIME);
    const endMinutes = timeToMinutes(WORK_END_TIME);
    const slots = [];

    for (let start = startMinutes; start + WORKOUT_DURATION_MINUTES <= endMinutes; start += WORKOUT_DURATION_MINUTES) {
      slots.push({
        start: minutesToTime(start),
        end: minutesToTime(start + WORKOUT_DURATION_MINUTES)
      });
    }

    return slots;
  }

  function getBookingInterval(booking) {
    const start = timeToMinutes(booking.time);
    const duration = booking.durationMinutes || WORKOUT_DURATION_MINUTES;
    return { start, end: start + duration };
  }

  function intervalsOverlap(first, second) {
    return first.start < second.end && second.start < first.end;
  }

  function getTrainerDaySchedule(state, trainerId, date) {
    const statusPriority = { pending: 1, confirmed: 2, completed: 3 };
    const bookings = state.bookings.filter((booking) =>
      booking.trainerId === trainerId &&
      booking.date === date &&
      Object.prototype.hasOwnProperty.call(statusPriority, booking.status)
    );

    return generateTimeSlots().map((slot) => {
      const interval = {
        start: timeToMinutes(slot.start),
        end: timeToMinutes(slot.end)
      };
      const booking = bookings
        .filter((item) => intervalsOverlap(interval, getBookingInterval(item)))
        .sort((a, b) => statusPriority[b.status] - statusPriority[a.status])[0];

      return {
        ...slot,
        status: booking ? booking.status : "free",
        bookingId: booking?.id || null,
        clientId: booking?.clientId || null
      };
    });
  }

  function createId(prefix, state) {
    const records = [
      ...state.users,
      ...state.trainers,
      ...state.clients,
      ...state.bookings,
      ...state.trainingPackages,
      ...state.completedWorkouts
    ];
    let id;

    do {
      const randomPart = window.crypto && typeof window.crypto.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      id = `${prefix}-${randomPart}`;
    } while (records.some((record) => record.id === id));

    return id;
  }

  function createInitialData(legacyData) {
    const state = {
      version: 2,
      activeUserId: "user-trainer-main",
      users: [
        { id: "user-trainer-main", role: "trainer", trainerId: "trainer-main" },
        { id: "user-trainer-irina", role: "trainer", trainerId: "trainer-irina" },
        { id: "user-client-maria", role: "client", clientId: "client-maria" },
        { id: "user-client-anton", role: "client", clientId: "client-anton" }
      ],
      trainers: [
        { id: "trainer-main", userId: "user-trainer-main", name: "Алексей Морозов" },
        { id: "trainer-irina", userId: "user-trainer-irina", name: "Ирина Волкова" }
      ],
      clients: [
        { id: "client-maria", userId: "user-client-maria", trainerId: "trainer-main", trainerIds: ["trainer-main", "trainer-irina"], name: "Мария Смирнова" },
        { id: "client-anton", userId: "user-client-anton", trainerId: "trainer-main", trainerIds: ["trainer-main", "trainer-irina"], name: "Антон Лебедев" }
      ],
      bookings: [],
      trainingPackages: [],
      completedWorkouts: []
    };

    const now = new Date().toISOString();
    const legacy = legacyData ? validateLegacyData(legacyData) : null;

    state.clients.forEach((client) => {
      const legacyClient = client.id === "client-maria" ? legacy : null;
      const archivedPackages = legacyClient
        ? legacyClient.history.map((item) => ({
          id: createId("package", state),
          clientId: client.id,
          number: item.packageNumber,
          capacity: PACKAGE_SIZE,
          used: PACKAGE_SIZE,
          status: "archived",
          paidAt: item.paymentConfirmedAt
        }))
        : [];
      const packageNumber = legacyClient ? legacyClient.packageNumber : 1;
      const used = legacyClient ? legacyClient.workoutCount : 0;

      state.trainingPackages.push(...archivedPackages, {
        id: createId("package", state),
        clientId: client.id,
        number: packageNumber,
        capacity: PACKAGE_SIZE,
        used,
        status: used === PACKAGE_SIZE ? "awaiting_payment" : "active",
        createdAt: now
      });
    });

    return state;
  }

  function validateLegacyData(value) {
    if (
      !value ||
      typeof value !== "object" ||
      !Number.isInteger(value.workoutCount) ||
      value.workoutCount < 0 ||
      value.workoutCount > PACKAGE_SIZE ||
      !Number.isInteger(value.packageNumber) ||
      !Array.isArray(value.history) ||
      value.packageNumber !== value.history.length + 1 ||
      !value.history.every((item, index) =>
        item &&
        item.packageNumber === index + 1 &&
        item.workoutCount === PACKAGE_SIZE &&
        typeof item.paymentConfirmedAt === "string" &&
        Number.isFinite(Date.parse(item.paymentConfirmedAt))
      )
    ) {
      throw new Error("Сохранённые данные старого счётчика повреждены. Они не были изменены.");
    }

    return value;
  }

  function isValidData(state) {
    if (
      !state ||
      state.version !== 2 ||
      !Array.isArray(state.users) ||
      !Array.isArray(state.trainers) ||
      !Array.isArray(state.clients) ||
      !Array.isArray(state.bookings) ||
      !Array.isArray(state.trainingPackages) ||
      !Array.isArray(state.completedWorkouts) ||
      !state.users.some((user) => user.id === state.activeUserId)
    ) {
      return false;
    }

    const ids = [
      ...state.users,
      ...state.trainers,
      ...state.clients,
      ...state.bookings,
      ...state.trainingPackages,
      ...state.completedWorkouts
    ].map((record) => record.id);

    if (ids.some((id) => typeof id !== "string") || new Set(ids).size !== ids.length) {
      return false;
    }

    const trainers = new Map(state.trainers.map((trainer) => [trainer.id, trainer]));
    const users = new Map(state.users.map((user) => [user.id, user]));
    const clients = new Map(state.clients.map((client) => [client.id, client]));

    if (!state.trainers.every((trainer) => users.get(trainer.userId)?.role === "trainer")) {
      return false;
    }

    if (!state.clients.every((client) =>
      trainers.has(client.trainerId) &&
      Array.isArray(client.trainerIds) &&
      client.trainerIds.includes(client.trainerId) &&
      client.trainerIds.every((trainerId) => trainers.has(trainerId)) &&
      users.get(client.userId)?.role === "client"
    )) {
      return false;
    }

    if (!state.bookings.every((booking) =>
      clients.has(booking.clientId) &&
      trainers.has(booking.trainerId) &&
      clients.get(booking.clientId).trainerIds.includes(booking.trainerId) &&
      BOOKING_STATUSES.includes(booking.status) &&
      /^\d{4}-\d{2}-\d{2}$/.test(booking.date) &&
      timeToMinutes(booking.time) !== null &&
      (booking.durationMinutes === undefined || booking.durationMinutes === WORKOUT_DURATION_MINUTES)
    )) {
      return false;
    }

    const packagesByClient = new Map();
    for (const trainingPackage of state.trainingPackages) {
      if (
        !clients.has(trainingPackage.clientId) ||
        !Number.isInteger(trainingPackage.number) ||
        trainingPackage.number < 1 ||
        trainingPackage.capacity !== PACKAGE_SIZE ||
        !Number.isInteger(trainingPackage.used) ||
        trainingPackage.used < 0 ||
        trainingPackage.used > PACKAGE_SIZE ||
        !["active", "awaiting_payment", "archived"].includes(trainingPackage.status)
      ) {
        return false;
      }

      const packages = packagesByClient.get(trainingPackage.clientId) || [];
      packages.push(trainingPackage);
      packagesByClient.set(trainingPackage.clientId, packages);
    }

    for (const client of state.clients) {
      const packages = (packagesByClient.get(client.id) || []).slice().sort((a, b) => a.number - b.number);
      if (
        packages.length === 0 ||
        packages.some((trainingPackage, index) =>
          trainingPackage.number !== index + 1 ||
          (index < packages.length - 1 && trainingPackage.status !== "archived")
        ) ||
        !["active", "awaiting_payment"].includes(packages[packages.length - 1].status)
      ) {
        return false;
      }

      const currentPackage = packages[packages.length - 1];
      if (
        (currentPackage.status === "active" && currentPackage.used >= PACKAGE_SIZE) ||
        (currentPackage.status === "awaiting_payment" && currentPackage.used !== PACKAGE_SIZE)
      ) {
        return false;
      }
    }

    const completedBookingIds = new Set();
    const allWorkoutsValid = state.completedWorkouts.every((workout) => {
      const booking = state.bookings.find((item) => item.id === workout.bookingId);
      const workoutPackage = state.trainingPackages.find((item) => item.id === workout.packageId);
      if (
        !clients.has(workout.clientId) ||
        !trainers.has(workout.trainerId) ||
        !workoutPackage ||
        workoutPackage.clientId !== workout.clientId ||
        !booking ||
        booking.status !== "completed" ||
        booking.clientId !== workout.clientId ||
        booking.trainerId !== workout.trainerId ||
        completedBookingIds.has(workout.bookingId) ||
        !Number.isFinite(Date.parse(workout.completedAt))
      ) {
        return false;
      }
      completedBookingIds.add(workout.bookingId);
      return true;
    });

    return allWorkoutsValid &&
      state.bookings.filter((booking) => booking.status === "completed").length === completedBookingIds.size;
  }

  function upgradeData(state) {
    if (!state || state.version !== 1) return state;

    const upgraded = JSON.parse(JSON.stringify(state));
    const trainer = upgraded.trainers.find((item) => item.id === "trainer-irina");
    if (!trainer) {
      upgraded.users.push({ id: "user-trainer-irina", role: "trainer", trainerId: "trainer-irina" });
      upgraded.trainers.push({
        id: "trainer-irina",
        userId: "user-trainer-irina",
        name: "Ирина Волкова"
      });
    }

    upgraded.clients.forEach((client) => {
      const trainerIds = Array.isArray(client.trainerIds) ? client.trainerIds : [client.trainerId];
      if (!trainerIds.includes("trainer-irina")) trainerIds.push("trainer-irina");
      client.trainerIds = trainerIds;
    });
    upgraded.version = 2;
    return upgraded;
  }

  function getCurrentPackage(state, clientId) {
    return state.trainingPackages.find((trainingPackage) =>
      trainingPackage.clientId === clientId &&
      ["active", "awaiting_payment"].includes(trainingPackage.status)
    );
  }

  function getUser(state, userId) {
    return state.users.find((user) => user.id === userId);
  }

  function getClientForUser(state, user) {
    return state.clients.find((client) => client.id === user.clientId);
  }

  function getTrainerForUser(state, user) {
    return state.trainers.find((trainer) => trainer.id === user.trainerId);
  }

  function isFutureSlot(date, time) {
    const [year, month, day] = date.split("-").map(Number);
    const startMinutes = timeToMinutes(time);
    if (startMinutes === null) return false;

    const endMinutes = timeToMinutes(WORK_END_TIME);
    if (
      startMinutes < timeToMinutes(WORK_START_TIME) ||
      startMinutes + WORKOUT_DURATION_MINUTES > endMinutes
    ) {
      return false;
    }

    const hour = Math.floor(startMinutes / 60);
    const minute = startMinutes % 60;
    const slot = new Date(year, month - 1, day, hour, minute);
    return slot.getFullYear() === year &&
      slot.getMonth() === month - 1 &&
      slot.getDate() === day &&
      slot > new Date();
  }

  function reduce(state, action) {
    const next = JSON.parse(JSON.stringify(state));
    const actor = getUser(next, action.userId || next.activeUserId);
    const now = new Date().toISOString();

    if (!actor) throw new Error("Демонстрационный аккаунт не найден.");

    switch (action.type) {
      case "SWITCH_ACCOUNT":
        if (!getUser(next, action.userId)) throw new Error("Демонстрационный аккаунт не найден.");
        next.activeUserId = action.userId;
        return next;

      case "CREATE_BOOKING": {
        if (actor.role !== "client") throw new Error("Записаться на тренировку может только подопечный.");
        const client = getClientForUser(next, actor);
        const trainer = next.trainers.find((item) => item.id === action.trainerId);
        const currentPackage = getCurrentPackage(next, client.id);

        if (!trainer || !client.trainerIds.includes(trainer.id)) {
          throw new Error("Выберите тренера, доступного в вашем профиле.");
        }
        if (!currentPackage || currentPackage.status !== "active" || currentPackage.used >= PACKAGE_SIZE) {
          throw new Error("В пакете закончились тренировки. Дождитесь подтверждения оплаты нового пакета.");
        }
        const selectedSlot = generateTimeSlots().find((slot) => slot.start === action.time);
        if (!selectedSlot || !/^\d{4}-\d{2}-\d{2}$/.test(action.date) || !isFutureSlot(action.date, action.time)) {
          throw new Error(`Выберите свободный часовой интервал с ${WORK_START_TIME} до ${WORK_END_TIME}.`);
        }
        if (next.bookings.some((booking) =>
          booking.clientId === client.id &&
          booking.date === action.date &&
          booking.time === action.time &&
          ["pending", "confirmed"].includes(booking.status)
        )) {
          throw new Error("У вас уже есть запись на это время.");
        }
        const requestedInterval = {
          start: timeToMinutes(selectedSlot.start),
          end: timeToMinutes(selectedSlot.end)
        };
        if (next.bookings.some((booking) =>
          booking.trainerId === trainer.id &&
          booking.date === action.date &&
          ["pending", "confirmed", "completed"].includes(booking.status) &&
          intervalsOverlap(requestedInterval, getBookingInterval(booking))
        )) {
          throw new Error("Этот интервал уже занят или ожидает подтверждения. Выберите другой.");
        }

        next.bookings.push({
          id: createId("booking", next),
          clientId: client.id,
          trainerId: trainer.id,
          date: action.date,
          time: action.time,
          durationMinutes: WORKOUT_DURATION_MINUTES,
          status: "pending",
          createdAt: now,
          updatedAt: now
        });
        return next;
      }

      case "UPDATE_BOOKING": {
        const booking = next.bookings.find((item) => item.id === action.bookingId);
        if (!booking) throw new Error("Заявка не найдена.");

        if (action.status === "cancelled") {
          const client = getClientForUser(next, actor);
          if (actor.role !== "client" || booking.clientId !== client.id) {
            throw new Error("Отменить эту заявку может только её владелец.");
          }
          if (!["pending", "confirmed"].includes(booking.status)) {
            throw new Error("Эту заявку уже нельзя отменить.");
          }
        } else {
          const trainer = getTrainerForUser(next, actor);
          if (actor.role !== "trainer" || !trainer || booking.trainerId !== trainer.id) {
            throw new Error("Изменить эту заявку может только её тренер.");
          }
          if (booking.status !== "pending" && action.status !== "completed") {
            throw new Error("Решение можно принять только по ожидающей заявке.");
          }

          if (action.status === "confirmed") {
            const client = next.clients.find((item) => item.id === booking.clientId);
            const currentPackage = getCurrentPackage(next, client.id);
            if (!currentPackage || currentPackage.status !== "active" || currentPackage.used >= PACKAGE_SIZE) {
              throw new Error("У подопечного закончились тренировки. Подтвердите оплату нового пакета.");
            }
            const requestedInterval = getBookingInterval(booking);
            if (next.bookings.some((item) =>
              item.id !== booking.id &&
              item.trainerId === booking.trainerId &&
              item.date === booking.date &&
              ["confirmed", "completed"].includes(item.status) &&
              intervalsOverlap(requestedInterval, getBookingInterval(item))
            )) {
              throw new Error("Этот интервал пересекается с другой подтверждённой тренировкой.");
            }
          } else if (action.status === "rejected") {
            if (booking.status !== "pending") throw new Error("Отклонить можно только ожидающую заявку.");
          } else if (action.status === "completed") {
            if (booking.status !== "confirmed") throw new Error("Завершить можно только подтверждённую тренировку.");
            if (next.completedWorkouts.some((workout) => workout.bookingId === booking.id)) {
              throw new Error("Эта тренировка уже учтена.");
            }

            const client = next.clients.find((item) => item.id === booking.clientId);
            const currentPackage = getCurrentPackage(next, client.id);
            if (!currentPackage || currentPackage.status !== "active" || currentPackage.used >= PACKAGE_SIZE) {
              throw new Error("Нет доступного пакета. Сначала подтвердите оплату нового пакета.");
            }

            currentPackage.used += 1;
            if (currentPackage.used === PACKAGE_SIZE) currentPackage.status = "awaiting_payment";
            next.completedWorkouts.push({
              id: createId("workout", next),
              bookingId: booking.id,
              clientId: client.id,
              trainerId: booking.trainerId,
              packageId: currentPackage.id,
              completedAt: now
            });
          } else {
            throw new Error("Неизвестный статус заявки.");
          }
        }

        booking.status = action.status;
        booking.updatedAt = now;
        return next;
      }

      case "CONFIRM_PAYMENT": {
        if (actor.role !== "trainer") throw new Error("Подтвердить оплату может только тренер.");
        const trainer = getTrainerForUser(next, actor);
        const client = next.clients.find((item) => item.id === action.clientId);
        if (!client || !client.trainerIds.includes(trainer.id)) {
          throw new Error("Подопечный не найден в вашем списке.");
        }

        const currentPackage = getCurrentPackage(next, client.id);
        if (!currentPackage || currentPackage.status !== "awaiting_payment") {
          throw new Error("Подтвердить оплату можно только для завершённого пакета.");
        }

        currentPackage.status = "archived";
        currentPackage.paidAt = now;
        next.trainingPackages.push({
          id: createId("package", next),
          clientId: client.id,
          number: currentPackage.number + 1,
          capacity: PACKAGE_SIZE,
          used: 0,
          status: "active",
          createdAt: now
        });
        return next;
      }

      default:
        throw new Error("Неизвестное действие.");
    }
  }

  window.FitnessDomain = {
    PACKAGE_SIZE,
    WORK_START_TIME,
    WORK_END_TIME,
    WORKOUT_DURATION_MINUTES,
    BOOKING_STATUSES,
    createInitialData,
    isValidData,
    upgradeData,
    generateTimeSlots,
    getTrainerDaySchedule,
    isFutureSlot,
    getCurrentPackage,
    getUser,
    getClientForUser,
    getTrainerForUser,
    reduce
  };
})();
