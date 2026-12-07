
/**
 * MEC Academy - Backend
 * Cloudflare Workers + Firebase
 * Projeto: metrologia-desenho
 *
 * Secrets:
 * SERVICE_ACCOUNT
 * ADMIN_UID
 */

const PROJECT = "metrologia-desenho";

const ORIGIN = "https://professorgaldino.github.io";

const API_KEY = "AIzaSyBKBE6XCf2TPbNpMsOjC_IeelfsvU6uBKM";

const BASE =
    `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

const DOCUMENT_PATH =
    `projects/${PROJECT}/databases/(default)/documents`;

const encoder = new TextEncoder();

let cachedToken = null;

// ==========================================
// RESPOSTAS HTTP
// ==========================================

function headers() {
    return {
        "Access-Control-Allow-Origin": ORIGIN,
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Vary": "Origin"
    };
}

function response(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: headers()
    });
}

class ApiError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

// ==========================================
// VALIDAÇÃO
// ==========================================

function id(value) {
    if (
        typeof value !== "string" ||
        !/^[a-zA-Z0-9_-]{1,100}$/.test(value)
    ) {
        throw new ApiError("Identificador inválido");
    }

    return value;
}

function unique(array) {
    return new Set(array).size === array.length;
}

function normalize(value) {
    return String(value)
        .normalize("NFC")
        .trim()
        .toLowerCase();
}

function base64url(buffer) {
    const bytes = new Uint8Array(buffer);

    let binary = "";

    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }

    return btoa(binary)
        .replace(/=/g, "")
        .replace(/\+/g, "-")
        .replace(/\//g, "_");
}

// ==========================================
// AUTENTICAÇÃO DO SERVIDOR GOOGLE
// ==========================================

async function getAccessToken(env) {

    if (
        cachedToken &&
        cachedToken.until > Date.now()
    ) {
        return cachedToken.value;
    }

    if (!env.SERVICE_ACCOUNT) {
        throw new Error("SERVICE_ACCOUNT não configurada");
    }

    const account = JSON.parse(env.SERVICE_ACCOUNT);

    if (
        !account.client_email ||
        !account.private_key ||
        account.project_id !== PROJECT
    ) {
        throw new Error("Conta de serviço inválida");
    }

    const now = Math.floor(Date.now() / 1000);

    const jwtHeader = base64url(
        encoder.encode(
            JSON.stringify({
                alg: "RS256",
                typ: "JWT"
            })
        )
    );

    const jwtPayload = base64url(
        encoder.encode(
            JSON.stringify({
                iss: account.client_email,
                scope: "https://www.googleapis.com/auth/datastore",
                aud: "https://oauth2.googleapis.com/token",
                iat: now,
                exp: now + 3600
            })
        )
    );

    const privateKey = account.private_key
        .replace(/-----BEGIN PRIVATE KEY-----/g, "")
        .replace(/-----END PRIVATE KEY-----/g, "")
        .replace(/\s/g, "");

    const keyBytes = Uint8Array.from(
        atob(privateKey),
        character => character.charCodeAt(0)
    );

    const cryptoKey = await crypto.subtle.importKey(
        "pkcs8",
        keyBytes,
        {
            name: "RSASSA-PKCS1-v1_5",
            hash: "SHA-256"
        },
        false,
        ["sign"]
    );

    const unsignedToken =
        `${jwtHeader}.${jwtPayload}`;

    const signature = base64url(
        await crypto.subtle.sign(
            "RSASSA-PKCS1-v1_5",
            cryptoKey,
            encoder.encode(unsignedToken)
        )
    );

    const jwt = `${unsignedToken}.${signature}`;

    const result = await fetch(
        "https://oauth2.googleapis.com/token",
        {
            method: "POST",
            headers: {
                "Content-Type":
                    "application/x-www-form-urlencoded"
            },
            body: new URLSearchParams({
                grant_type:
                    "urn:ietf:params:oauth:grant-type:jwt-bearer",
                assertion: jwt
            })
        }
    );

    const data = await result.json();

    if (!result.ok || !data.access_token) {
        throw new Error("Falha na autenticação do servidor");
    }

    cachedToken = {
        value: data.access_token,
        until:
            Date.now() +
            Math.max(
                0,
                (Number(data.expires_in || 3600) - 120) * 1000
            )
    };

    return cachedToken.value;
}

// ==========================================
// FIRESTORE
// ==========================================

function pack(data) {
    return {
        fields: {
            json: {
                stringValue: JSON.stringify(data)
            }
        }
    };
}

function unpack(document) {
    return JSON.parse(
        document.fields.json.stringValue
    );
}

async function database(
    env,
    path,
    method = "GET",
    body
) {

    const token = await getAccessToken(env);

    const result = await fetch(BASE + path, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
        },
        body:
            body === undefined
                ? undefined
                : JSON.stringify(body)
    });

    if (result.status === 404 && method === "GET") {
        return null;
    }

    if (
        result.status === 409 ||
        result.status === 412
    ) {
        throw new ApiError(
            "Os dados foram alterados. Tente novamente.",
            409
        );
    }

    if (!result.ok) {
        console.error(
            "Firestore HTTP:",
            result.status
        );

        throw new Error(
            "Operação de banco recusada"
        );
    }

    return result.json();
}

async function get(env, path) {

    const document = await database(
        env,
        "/" + path
    );

    if (!document) {
        return null;
    }

    return {
        data: unpack(document),
        version: document.updateTime
    };
}

async function put(env, path, data) {
    return database(
        env,
        "/" + path,
        "PATCH",
        pack(data)
    );
}

async function create(env, path, data) {

    return database(
        env,
        ":commit",
        "POST",
        {
            writes: [
                {
                    update: {
                        name: `${DOCUMENT_PATH}/${path}`,
                        ...pack(data)
                    },
                    currentDocument: {
                        exists: false
                    }
                }
            ]
        }
    );
}

async function list(env, path) {

    const documents = [];

    let pageToken;

    do {

        const query =
            "?pageSize=100" +
            (
                pageToken
                    ? "&pageToken=" +
                      encodeURIComponent(pageToken)
                    : ""
            );

        const result = await database(
            env,
            "/" + path + query
        );

        documents.push(
            ...(result?.documents || []).map(unpack)
        );

        pageToken = result?.nextPageToken;

    } while (pageToken);

    return documents;
}

// ==========================================
// IDENTIFICAÇÃO DO USUÁRIO
// ==========================================

async function identity(request) {

    const authorization =
        request.headers.get("Authorization");

    const token = authorization
        ?.match(/^Bearer (.+)$/)?.[1];

    if (!token) {
        throw new ApiError(
            "Faça login para continuar",
            401
        );
    }

    const result = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                idToken: token
            })
        }
    );

    const data = await result.json();

    const user = data.users?.[0];

    if (!result.ok || !user || user.disabled) {
        throw new ApiError(
            "Sessão inválida. Entre novamente.",
            401
        );
    }

    if (!user.emailVerified) {
        throw new ApiError(
            "Confirme seu e-mail antes de continuar.",
            403
        );
    }

    return id(user.localId);
}

// ==========================================
// PERMISSÕES
// ==========================================

async function getRole(env, uid) {

    if (
        env.ADMIN_UID &&
        uid === env.ADMIN_UID.trim()
    ) {
        return "admin";
    }

    const document = await get(
        env,
        "roles/" + uid
    );

    const role = document?.data?.role;

    if (
        role === "admin" ||
        role === "teacher"
    ) {
        return role;
    }

    return "student";
}

// ==========================================
// EMBARALHAMENTO DE QUESTÕES
// ==========================================

function shuffle(array) {

    const result = [...array];

    for (
        let i = result.length - 1;
        i > 0;
        i--
    ) {

        const random =
            crypto.getRandomValues(
                new Uint32Array(1)
            )[0];

        const j = random % (i + 1);

        [result[i], result[j]] =
            [result[j], result[i]];
    }

    return result;
}

// ==========================================
// CONTROLE DE PROGRESSÃO
// ==========================================

async function access(
    env,
    uid,
    courseId,
    lessonId
) {

    courseId = id(courseId);
    lessonId = id(lessonId);

    const document = await get(
        env,
        "courses/" + courseId
    );

    const course = document?.data;

    if (!course) {
        throw new ApiError(
            "Curso inexistente",
            404
        );
    }

    const index = course.lessons.findIndex(
        lesson => lesson.id === lessonId
    );

    if (index < 0) {
        throw new ApiError(
            "Aula inexistente",
            404
        );
    }

    const progressDocument = await get(
        env,
        "progress/" + uid + "_" + courseId
    );

    const progress =
        progressDocument?.data || {
            done: []
        };

    const previousLessons =
        course.lessons.slice(0, index);

    const authorized = previousLessons.every(
        lesson =>
            progress.done.includes(lesson.id)
    );

    if (!authorized) {
        throw new ApiError(
            "Aula bloqueada. Conclua as etapas anteriores.",
            403
        );
    }

    return {
        course,
        lesson: course.lessons[index],
        p: progress
    };
}

// ==========================================
// PAINEL DO ALUNO
// ==========================================

async function home(env, uid, role) {

    const courses = await list(
        env,
        "courses"
    );

    let xp = 0;

    const output = [];

    for (const course of courses) {

        const document = await get(
            env,
            "progress/" + uid + "_" + course.id
        );

        const progress =
            document?.data || {
                done: []
            };

        xp += progress.done.length * 100;

        const lessons = course.lessons.map(
            (lesson, index) => {

                const open = course.lessons
                    .slice(0, index)
                    .every(previous =>
                        progress.done.includes(
                            previous.id
                        )
                    );

                return {
                    id: lesson.id,
                    title: lesson.title,
                    done: progress.done.includes(
                        lesson.id
                    ),
                    open
                };
            }
        );

        const completed = lessons.filter(
            lesson => lesson.done
        ).length;

        const percentage = lessons.length
            ? Math.round(
                completed / lessons.length * 100
            )
            : 0;

        output.push({
            id: course.id,
            title: course.title,
            lessons,
            percentage,
            completed,
            total: lessons.length
        });
    }

    return {
        role,
        xp,
        level: Math.floor(xp / 500) + 1,
        courses: output
    };
}

// ==========================================
// PUBLICAÇÃO DE CURSOS
// ==========================================

async function publishCourse(
    env,
    role,
    course
) {

    if (role !== "admin") {
        throw new ApiError(
            "Somente administradores podem publicar cursos.",
            403
        );
    }

    if (!course || typeof course !== "object") {
        throw new ApiError("Curso inválido");
    }

    id(course.id);

    if (
        typeof course.title !== "string" ||
        !course.title.trim() ||
        !Array.isArray(course.lessons) ||
        !course.lessons.length
    ) {
        throw new ApiError("Curso inválido");
    }

    if (
        !unique(
            course.lessons.map(
                lesson => id(lesson.id)
            )
        )
    ) {
        throw new ApiError("Aulas duplicadas");
    }

    for (const lesson of course.lessons) {

        if (
            typeof lesson.title !== "string" ||
            !lesson.title.trim() ||
            typeof lesson.content !== "string" ||
            !Number.isFinite(lesson.minimum) ||
            lesson.minimum < 1 ||
            lesson.minimum > 100 ||
            !Array.isArray(lesson.questions) ||
            !lesson.questions.length
        ) {
            throw new ApiError("Aula inválida");
        }

        if (
            !unique(
                lesson.questions.map(
                    question => id(question.id)
                )
            )
        ) {
            throw new ApiError(
                "Questões duplicadas"
            );
        }

        for (const question of lesson.questions) {

            if (
                typeof question.prompt !== "string" ||
                !question.prompt.trim() ||
                typeof question.answer !== "string" ||
                !question.answer.trim()
            ) {
                throw new ApiError(
                    "Questão inválida"
                );
            }

            if (question.options !== undefined) {

                if (
                    !Array.isArray(question.options) ||
                    question.options.length < 2 ||
                    !question.options.every(
                        option =>
                            typeof option === "string"
                    ) ||
                    !unique(question.options) ||
                    !question.options.includes(
                        question.answer
                    )
                ) {
                    throw new ApiError(
                        "Alternativas inválidas"
                    );
                }
            }
        }
    }

    const existing = await get(
        env,
        "courses/" + course.id
    );

    if (existing) {
        throw new ApiError(
            "Curso existente. Utilize outro identificador.",
            409
        );
    }

    const size = encoder.encode(
        JSON.stringify(course)
    ).length;

    if (size > 450000) {
        throw new ApiError(
            "Curso muito grande para esta versão."
        );
    }

    await create(
        env,
        "courses/" + course.id,
        course
    );

    return {
        ok: true,
        message: "Curso publicado com sucesso"
    };
}

// ==========================================
// ABRIR AULA
// ==========================================

async function openLesson(
    env,
    uid,
    body
) {

    const { lesson } = await access(
        env,
        uid,
        body.course,
        body.id
    );

    return {
        title: lesson.title,
        content: lesson.content,
        minimum: lesson.minimum
    };
}

// ==========================================
// INICIAR AVALIAÇÃO
// ==========================================

async function startAssessment(
    env,
    uid,
    body
) {

    const { lesson } = await access(
        env,
        uid,
        body.course,
        body.id
    );

    const questions = shuffle(
        lesson.questions
    ).slice(0, 10);

    const attempt = {
        id: crypto.randomUUID(),
        uid,
        course: body.course,
        lesson: body.id,
        minimum: lesson.minimum,
        questions,
        created: Date.now(),
        status: "open"
    };

    await create(
        env,
        "attempts/" + attempt.id,
        attempt
    );

    return {
        id: attempt.id,
        minimum: attempt.minimum,
        questions: questions.map(
            question => ({
                id: question.id,
                prompt: question.prompt,
                options: question.options
                    ? shuffle(question.options)
                    : undefined
            })
        )
    };
}

// ==========================================
// CORREÇÃO SEGURA DA AVALIAÇÃO
// ==========================================

async function submitAssessment(
    env,
    uid,
    body
) {

    const path =
        "attempts/" + id(body.attempt);

    const document = await get(
        env,
        path
    );

    const attempt = document?.data;

    if (
        !attempt ||
        attempt.uid !== uid
    ) {
        throw new ApiError(
            "Tentativa inválida",
            403
        );
    }

    if (attempt.status === "submitted") {

        return {
            score: attempt.score,
            passed: attempt.passed,
            feedback: attempt.feedback || []
        };
    }

    if (
        attempt.status !== "open" ||
        Date.now() - attempt.created > 86400000
    ) {
        throw new ApiError(
            "Tentativa expirada"
        );
    }

    await access(
        env,
        uid,
        attempt.course,
        attempt.lesson
    );

    const answers = body.answers;

    if (
        !answers ||
        typeof answers !== "object" ||
        Array.isArray(answers)
    ) {
        throw new ApiError(
            "Respostas inválidas"
        );
    }

    let correct = 0;

    const feedback = [];

    const validatedAnswers = {};

    for (const question of attempt.questions) {

        const answer = answers[question.id];

        if (
            typeof answer === "string" &&
            answer.length > 2000
        ) {
            throw new ApiError(
                "Resposta muito extensa"
            );
        }

        validatedAnswers[question.id] =
            typeof answer === "string"
                ? answer
                : "";

        if (
            typeof answer === "string" &&
            normalize(answer) ===
                normalize(question.answer)
        ) {
            correct++;
        } else {
            feedback.push(
                "Revise: " +
                (question.skill || question.prompt)
            );
        }
    }

    const score = Math.floor(
        correct / attempt.questions.length * 100
    );

    const passed = score >= attempt.minimum;

    const submittedAttempt = {
        ...attempt,
        status: "submitted",
        submittedAt: Date.now(),
        score,
        passed,
        correct,
        feedback,
        answers: validatedAnswers
    };

    const writes = [
        {
            update: {
                name: `${DOCUMENT_PATH}/${path}`,
                ...pack(submittedAttempt)
            },
            currentDocument: {
                updateTime: document.version
            }
        }
    ];

    // Desbloqueia a próxima aula somente
    // quando o aluno atinge a nota mínima.

    if (passed) {

        const progressPath =
            "progress/" +
            uid +
            "_" +
            attempt.course;

        const progressDocument = await get(
            env,
            progressPath
        );

        const previousProgress =
            progressDocument?.data || {};

        const done = [
            ...new Set([
                ...(previousProgress.done || []),
                attempt.lesson
            ])
        ];

        const progress = {
            ...previousProgress,
            done,
            updatedAt: Date.now()
        };

        writes.push({
            update: {
                name:
                    `${DOCUMENT_PATH}/${progressPath}`,
                ...pack(progress)
            },
            currentDocument:
                progressDocument
                    ? {
                        updateTime:
                            progressDocument.version
                    }
                    : {
                        exists: false
                    }
        });
    }

    // Grava avaliação e progresso atomicamente.

    await database(
        env,
        ":commit",
        "POST",
        { writes }
    );

    return {
        score,
        passed,
        correct,
        total: attempt.questions.length,
        minimum: attempt.minimum,
        feedback,
        message: passed
            ? "Parabéns! Próxima etapa desbloqueada."
            : "Revise o conteúdo e tente novamente."
    };
}

// ==========================================
// ROTAS DA API
// ==========================================

async function run(env, uid, body) {

    if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body)
    ) {
        throw new ApiError(
            "Requisição inválida"
        );
    }

    const role = await getRole(
        env,
        uid
    );

    switch (body.action) {

        case "home":
            return home(
                env,
                uid,
                role
            );

        case "publish":
            return publishCourse(
                env,
                role,
                body.course
            );

        case "lesson":
            return openLesson(
                env,
                uid,
                body
            );

        case "start":
            return startAssessment(
                env,
                uid,
                body
            );

        case "submit":
            return submitAssessment(
                env,
                uid,
                body
            );

        default:
            throw new ApiError(
                "Ação desconhecida",
                404
            );
    }
}

// ==========================================
// CLOUDFLARE WORKER
// ==========================================

export default {

    async fetch(request, env) {

        try {

            // Teste público de disponibilidade.
            // Não retorna informações privadas.

            if (request.method === "GET") {

                return response({
                    status: "online",
                    service: "MEC Academy API",
                    version: "1.1.0"
                });
            }

            const requestOrigin =
                request.headers.get("Origin");

            if (requestOrigin !== ORIGIN) {
                return response({
                    error: "Origem não autorizada"
                }, 403);
            }

            // Requisições CORS.

            if (request.method === "OPTIONS") {

                return new Response(null, {
                    status: 204,
                    headers: headers()
                });
            }

            if (request.method !== "POST") {

                return response({
                    error: "Método não permitido"
                }, 405);
            }

            const contentType =
                request.headers.get(
                    "Content-Type"
                ) || "";

            if (
                !contentType.includes(
                    "application/json"
                )
            ) {
                throw new ApiError(
                    "Formato de requisição inválido",
                    415
                );
            }

            const length = Number(
                request.headers.get(
                    "Content-Length"
                ) || 0
            );

            if (length > 500000) {
                throw new ApiError(
                    "Requisição muito grande",
                    413
                );
            }

            const raw = await request.text();

            if (
                encoder.encode(raw).length > 500000
            ) {
                throw new ApiError(
                    "Requisição muito grande",
                    413
                );
            }

            let body;

            try {
                body = JSON.parse(raw);
            } catch {
                throw new ApiError(
                    "JSON inválido"
                );
            }

            const uid = await identity(request);

            const result = await run(
                env,
                uid,
                body
            );

            return response(result);

        } catch (error) {

            if (error instanceof ApiError) {

                return response({
                    error: error.message
                }, error.status);
            }

            console.error(
                "Erro interno da MEC Academy:",
                error.name
            );

            return response({
                error:
                    "Erro interno do servidor. Tente novamente."
            }, 500);
        }
    }
};
