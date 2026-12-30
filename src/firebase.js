import { initializeApp } from 'firebase/app'
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  connectAuthEmulator,
} from 'firebase/auth'
import {
  getFirestore,
  collection,
  addDoc,
  setDoc,
  updateDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  where,
  serverTimestamp,
  runTransaction,
  connectFirestoreEmulator,
} from 'firebase/firestore'
import { SELF_ASSIGNABLE_ROLES, ROLES } from './utils/constants.js'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-kindconnect.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-kindconnect',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-kindconnect.appspot.com',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '000000000000',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:000000000000:web:demo',
}

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)

if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
  try {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
    connectFirestoreEmulator(db, '127.0.0.1', 8080)
  } catch {
    // Already connected during HMR
  }
}

export const getIdToken = async () => {
  const user = auth.currentUser
  if (!user) return null
  return user.getIdToken()
}

// ─── AUTH & USER PROFILES ───────────────────────────────────

export const registerUser = async ({ email, password, displayName, role = ROLES.CITIZEN }) => {
  const safeRole = SELF_ASSIGNABLE_ROLES.includes(role) ? role : ROLES.CITIZEN
  const cred = await createUserWithEmailAndPassword(auth, email, password)
  if (displayName) {
    await updateProfile(cred.user, { displayName })
  }
  const profile = {
    email: cred.user.email,
    displayName: displayName || email.split('@')[0],
    role: safeRole,
    organizationId: 'default',
    createdAt: serverTimestamp(),
  }
  await setDoc(doc(db, 'users', cred.user.uid), profile)
  return { user: cred.user, profile }
}

export const loginUser = async ({ email, password }) => {
  const cred = await signInWithEmailAndPassword(auth, email, password)
  const profile = await getUserProfile(cred.user.uid)
  return { user: cred.user, profile }
}

export const logoutUser = () => signOut(auth)

export const observeAuth = (callback) => onAuthStateChanged(auth, callback)

export const getUserProfile = async (uid) => {
  if (!uid) return null
  const snap = await getDoc(doc(db, 'users', uid))
  return snap.exists() ? { id: snap.id, ...snap.data() } : null
}

// ─── AUDIT LOGGING ──────────────────────────────────────────

export const logAuditEvent = async ({ action, entityType, entityId, details = {}, reason = '' }) => {
  const user = auth.currentUser
  if (!user) return null
  try {
    const ref = await addDoc(collection(db, 'audit_logs'), {
      actorUid: user.uid,
      actorEmail: user.email || null,
      action,
      entityType,
      entityId,
      details,
      reason,
      createdAt: serverTimestamp(),
    })
    return ref.id
  } catch (err) {
    console.warn('Audit log write skipped:', err.message)
    return null
  }
}

// ─── REPORTS ────────────────────────────────────────────────

export const addReport = async (data) => {
  const user = auth.currentUser
  const ref = await addDoc(collection(db, 'reports'), {
    ...data,
    reporterUid: data.reporterUid || user?.uid || 'anonymous',
    organizationId: data.organizationId || 'default',
    createdAt: serverTimestamp(),
    aiStatus: 'pending',
    urgencyScore: null,
    urgencyLevel: null,
    aiSummary: null,
    aiActionCategory: null,
    aiReason: null,
    scoringMethod: null,
    scoringVersion: null,
    needsHumanReview: false,
    verified: false,
    status: 'open',
    assignedTaskId: null,
  })
  return ref.id
}

export const updateReport = async (id, fields) => {
  await updateDoc(doc(db, 'reports', id), fields)
}

export const overrideReportUrgency = async (id, { urgencyScore, urgencyLevel, reason }) => {
  await updateDoc(doc(db, 'reports', id), {
    urgencyScore,
    urgencyLevel,
    urgencyOverrideReason: reason,
    urgencyOverriddenAt: new Date().toISOString(),
    urgencyOverriddenBy: auth.currentUser?.uid || null,
    needsHumanReview: false,
  })
  await logAuditEvent({
    action: 'override_urgency',
    entityType: 'report',
    entityId: id,
    details: { urgencyScore, urgencyLevel },
    reason,
  })
}

export const subscribeToReports = (callback, onError) => {
  const q = query(collection(db, 'reports'), orderBy('urgencyScore', 'desc'))
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
    },
    (err) => {
      console.error('Firestore reports subscription error:', err)
      if (onError) onError(err)
    }
  )
}

export const getReports = async () => {
  const snap = await getDocs(collection(db, 'reports'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

// ─── VOLUNTEERS ─────────────────────────────────────────────

export const addVolunteer = async (data) => {
  const user = auth.currentUser
  const ref = await addDoc(collection(db, 'volunteers'), {
    ...data,
    ownerUid: data.ownerUid || user?.uid || 'anonymous',
    registeredAt: serverTimestamp(),
    tasksCompleted: 0,
    reliabilityScore: 50,
  })
  return ref.id
}

export const getVolunteers = async () => {
  const snap = await getDocs(collection(db, 'volunteers'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export const subscribeToVolunteers = (callback, onError) => {
  return onSnapshot(
    collection(db, 'volunteers'),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('Firestore volunteers subscription error:', err)
      if (onError) onError(err)
    }
  )
}

export const updateVolunteer = async (id, fields) => {
  await updateDoc(doc(db, 'volunteers', id), fields)
}

// ─── TASKS ──────────────────────────────────────────────────

export const addTask = async (data) => {
  const ref = await addDoc(collection(db, 'tasks'), {
    ...data,
    organizationId: data.organizationId || 'default',
    verified: false,
    createdAt: serverTimestamp(),
    statusHistory: [{ status: 'assigned', at: new Date().toISOString() }],
    completionNote: null,
    completionPhotoUrl: null,
  })
  return ref.id
}

export const updateTask = async (id, fields) => {
  await updateDoc(doc(db, 'tasks', id), fields)
}

export const getTasksForVolunteer = (volunteerId, callback, onError) => {
  const q = query(collection(db, 'tasks'), where('volunteerId', '==', volunteerId))
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('Firestore volunteer tasks error:', err)
      if (onError) onError(err)
    }
  )
}

export const getTasks = async () => {
  const snap = await getDocs(collection(db, 'tasks'))
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
}

export const subscribeToTasks = (callback, onError) => {
  return onSnapshot(
    collection(db, 'tasks'),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('Firestore tasks subscription error:', err)
      if (onError) onError(err)
    }
  )
}

// ─── INSIGHTS & CLUSTERS ────────────────────────────────────

export const subscribeToInsights = (callback, onError) => {
  const q = query(collection(db, 'insights'), orderBy('generatedAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('Firestore insights subscription error:', err)
      if (onError) onError(err)
    }
  )
}

export const subscribeToClusters = (callback, onError) => {
  const q = query(collection(db, 'clusters'), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('Firestore clusters subscription error:', err)
      if (onError) onError(err)
    }
  )
}

// ─── FEATURE 2: RESOURCES, REQUESTS & ATOMIC ALLOCATION ────

export const addResourceItem = async (data) => {
  const qty = Number(data.availableQuantity)
  if (!Number.isFinite(qty) || qty < 0) {
    throw new Error('Available quantity must be a non-negative number')
  }
  const ref = await addDoc(collection(db, 'resources'), {
    itemName: String(data.itemName || '').trim(),
    category: data.category,
    unit: data.unit,
    location: String(data.location || '').trim(),
    organizationId: data.organizationId || 'default',
    availableQuantity: qty,
    reservedQuantity: 0,
    distributedQuantity: 0,
    updatedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedByUid: auth.currentUser?.uid || null,
  })
  await logAuditEvent({
    action: 'create_resource',
    entityType: 'resource',
    entityId: ref.id,
    details: { itemName: data.itemName, category: data.category, quantity: qty, unit: data.unit },
  })
  return ref.id
}

export const subscribeToResources = (callback, onError) => {
  return onSnapshot(
    collection(db, 'resources'),
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('Firestore resources error:', err)
      if (onError) onError(err)
    }
  )
}

export const addResourceRequest = async (data) => {
  const qty = Number(data.requestedQuantity)
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error('Requested quantity must be greater than zero')
  }
  const ref = await addDoc(collection(db, 'resource_requests'), {
    category: data.category,
    itemName: String(data.itemName || '').trim(),
    unit: data.unit,
    requestedQuantity: qty,
    allocatedQuantity: 0,
    urgencyLevel: data.urgencyLevel || 'Medium',
    location: String(data.location || '').trim(),
    reportId: data.reportId || null,
    clusterId: data.clusterId || null,
    organizationId: data.organizationId || 'default',
    requestedByUid: auth.currentUser?.uid || 'anonymous',
    status: 'open',
    createdAt: serverTimestamp(),
  })
  return ref.id
}

export const subscribeToResourceRequests = (callback, onError) => {
  const q = query(collection(db, 'resource_requests'), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('Firestore resource_requests error:', err)
      if (onError) onError(err)
    }
  )
}

export const subscribeToAllocations = (callback, onError) => {
  const q = query(collection(db, 'allocations'), orderBy('createdAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => callback(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
    (err) => {
      console.error('Firestore allocations error:', err)
      if (onError) onError(err)
    }
  )
}

export const allocateResourceAtomic = async ({ resourceId, requestId, quantity, note = '' }) => {
  const allocQty = Number(quantity)
  if (!Number.isFinite(allocQty) || allocQty <= 0) {
    throw new Error('Allocation quantity must be greater than zero')
  }

  const resRef = doc(db, 'resources', resourceId)
  const reqRef = doc(db, 'resource_requests', requestId)
  const allocRef = doc(collection(db, 'allocations'))

  await runTransaction(db, async (tx) => {
    const [resSnap, reqSnap] = await Promise.all([tx.get(resRef), tx.get(reqRef)])
    if (!resSnap.exists()) throw new Error('Inventory item not found')
    if (!reqSnap.exists()) throw new Error('Resource request not found')

    const resData = resSnap.data()
    const reqData = reqSnap.data()

    if (String(resData.category).toLowerCase() !== String(reqData.category).toLowerCase()) {
      throw new Error('Category mismatch between inventory and request')
    }
    if (String(resData.unit).toLowerCase() !== String(reqData.unit).toLowerCase()) {
      throw new Error(`Incompatible units: ${resData.unit} vs ${reqData.unit}`)
    }

    const available = Number(resData.availableQuantity) || 0
    const reserved = Number(resData.reservedQuantity) || 0
    const unallocated = available - reserved
    if (allocQty > unallocated) {
      throw new Error(`Insufficient stock: only ${unallocated} ${resData.unit} unallocated`)
    }

    const requested = Number(reqData.requestedQuantity) || 0
    const alreadyAllocated = Number(reqData.allocatedQuantity) || 0
    const remainingNeed = requested - alreadyAllocated
    if (allocQty > remainingNeed) {
      throw new Error(`Allocation exceeds remaining request need (${remainingNeed} ${reqData.unit})`)
    }

    const newAllocated = alreadyAllocated + allocQty
    const newReqStatus = newAllocated >= requested ? 'fulfilled' : 'partially_allocated'

    tx.update(resRef, {
      reservedQuantity: reserved + allocQty,
      updatedAt: serverTimestamp(),
      updatedByUid: auth.currentUser?.uid || null,
    })

    tx.update(reqRef, {
      allocatedQuantity: newAllocated,
      status: newReqStatus,
      updatedAt: serverTimestamp(),
    })

    tx.set(allocRef, {
      resourceId,
      requestId,
      category: resData.category,
      itemName: resData.itemName,
      unit: resData.unit,
      quantity: allocQty,
      status: 'reserved',
      organizationId: resData.organizationId || 'default',
      approvedByUid: auth.currentUser?.uid || null,
      note: String(note || '').trim(),
      createdAt: serverTimestamp(),
    })
  })

  await logAuditEvent({
    action: 'allocate_resource',
    entityType: 'allocation',
    entityId: allocRef.id,
    details: { resourceId, requestId, quantity: allocQty },
    reason: note,
  })
  return allocRef.id
}

export const distributeAllocationAtomic = async (allocationId) => {
  const allocRef = doc(db, 'allocations', allocationId)

  await runTransaction(db, async (tx) => {
    const allocSnap = await tx.get(allocRef)
    if (!allocSnap.exists()) throw new Error('Allocation record not found')
    const allocData = allocSnap.data()
    if (allocData.status !== 'reserved') {
      throw new Error(`Cannot distribute allocation in status "${allocData.status}"`)
    }

    const resRef = doc(db, 'resources', allocData.resourceId)
    const resSnap = await tx.get(resRef)
    if (!resSnap.exists()) throw new Error('Inventory item not found')
    const resData = resSnap.data()

    const qty = Number(allocData.quantity) || 0
    const newAvailable = (Number(resData.availableQuantity) || 0) - qty
    const newReserved = (Number(resData.reservedQuantity) || 0) - qty
    if (newAvailable < 0 || newReserved < 0) {
      throw new Error('Inventory integrity violation: distribution would produce negative balance')
    }

    tx.update(resRef, {
      availableQuantity: newAvailable,
      reservedQuantity: newReserved,
      distributedQuantity: (Number(resData.distributedQuantity) || 0) + qty,
      updatedAt: serverTimestamp(),
    })

    tx.update(allocRef, {
      status: 'distributed',
      distributedAt: serverTimestamp(),
      distributedByUid: auth.currentUser?.uid || null,
    })
  })

  await logAuditEvent({
    action: 'distribute_resource',
    entityType: 'allocation',
    entityId: allocationId,
  })
}

export const rejectResourceRequest = async (requestId, reason = '') => {
  await updateDoc(doc(db, 'resource_requests', requestId), {
    status: 'rejected',
    rejectionReason: reason,
    updatedAt: serverTimestamp(),
  })
  await logAuditEvent({
    action: 'reject_resource_request',
    entityType: 'resource_request',
    entityId: requestId,
    reason,
  })
}
