// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/**
 * @title DiplomaRegistry
 * @notice Registre d'ancrage et de vérification de diplômes.
 * @dev Aucune donnée personnelle en clair n'est stockée : uniquement des
 *      empreintes SHA-256, des adresses et une URI opaque vers le stockage off-chain.
 *      Le contrat ne fait aucun appel externe et ne détient pas d'ether :
 *      il n'y a donc pas de surface de réentrance.
 */
contract DiplomaRegistry is Ownable2Step, Pausable, EIP712 {
    // ---------------------------------------------------------------- Types

    enum Status {
        Unknown, // diplôme inexistant
        Valid,
        Revoked, // révoqué explicitement
        Compromised // émis après la date de compromission de la clé émettrice
    }

    enum Reason {
        None,
        Error, // erreur de saisie : le même PDF peut être réémis
        Fraud,
        Plagiarism
    }

    /// @dev Champs ordonnés pour tenir dans 4 slots de stockage (gas).
    struct Diploma {
        bytes32 hash; // slot 0
        address student; // slot 1 (20 o)
        uint64 issuedAt; //        (8 o)
        Reason reason; //          (1 o)
        address issuer; // slot 2 (20 o)
        uint64 revokedAt; //       (8 o)
        string metadataURI; // slot 3
    }

    struct Issuance {
        address student;
        bytes32 diplomaHash;
        string metadataURI;
    }

    // ---------------------------------------------------------------- Constantes et état

    uint256 public constant MAX_BATCH = 50;
    uint256 public constant MAX_URI_LENGTH = 200;

    bytes32 private constant ISSUE_TYPEHASH = keccak256(
        "Issue(address student,bytes32 diplomaHash,string metadataURI,uint256 nonce,uint256 deadline)"
    );

    /// @notice Nombre de diplômes émis ; les identifiants vont de 1 à diplomaCount.
    uint256 public diplomaCount;

    /// @notice Institution à laquelle appartient une adresse émettrice (0 = non autorisée).
    mapping(address => uint256) public institutionOf;
    /// @notice Nom public de l'institution (personne morale, pas une donnée personnelle).
    mapping(uint256 => string) public institutionName;
    uint256 public institutionCount;

    /// @notice Date à partir de laquelle les émissions d'une clé sont considérées frauduleuses.
    mapping(address => uint64) public compromisedSince;

    /// @notice Dernier identifiant ancré pour une empreinte donnée.
    mapping(bytes32 => uint256) public idOfHash;

    /// @notice Anti-rejeu des signatures EIP-712.
    mapping(address => uint256) public nonces;

    mapping(uint256 => Diploma) private _diplomas;
    mapping(address => uint256[]) private _studentDiplomas;
    /// @dev Institution au moment de l'émission : survit à la rotation des clés.
    mapping(uint256 => uint256) public diplomaInstitution;
    /// @notice Auteur de la révocation : permet d'annuler celles faites avec une clé volée.
    mapping(uint256 => address) public revokedBy;

    // ---------------------------------------------------------------- Événements

    event InstitutionRegistered(uint256 indexed institutionId, string name);
    event IssuerAdded(address indexed issuer, uint256 indexed institutionId);
    event IssuerRemoved(address indexed issuer, uint256 indexed institutionId);
    event IssuerCompromised(address indexed issuer, uint64 since);
    event Issued(
        uint256 indexed id,
        address indexed student,
        address indexed issuer,
        bytes32 diplomaHash,
        string metadataURI
    );
    event Revoked(uint256 indexed id, address indexed by, Reason reason);

    // ---------------------------------------------------------------- Erreurs

    error NotIssuer(address account);
    error ZeroAddress();
    error EmptyHash();
    error InvalidURI();
    error EmptyName();
    error UnknownInstitution(uint256 institutionId);
    error AlreadyIssuer(address account);
    error KeyCompromised(address account);
    error HashAlreadyIssued(uint256 existingId);
    error UnknownDiploma(uint256 id);
    error AlreadyRevoked(uint256 id);
    error ReasonRequired();
    error NotAllowedToRevoke(address account);
    error BadBatchSize(uint256 size);
    error SignatureExpired();
    error InvalidDate();
    error RenounceDisabled();

    // ---------------------------------------------------------------- Construction

    constructor(address admin) Ownable(admin) EIP712("DiplomaRegistry", "1") {}

    // ---------------------------------------------------------------- Administration

    function registerInstitution(string calldata name) external onlyOwner returns (uint256 id) {
        if (bytes(name).length == 0) revert EmptyName();
        id = ++institutionCount;
        institutionName[id] = name;
        emit InstitutionRegistered(id, name);
    }

    function addIssuer(address issuer, uint256 institutionId) external onlyOwner {
        if (issuer == address(0)) revert ZeroAddress();
        if (institutionId == 0 || institutionId > institutionCount) {
            revert UnknownInstitution(institutionId);
        }
        if (institutionOf[issuer] != 0) revert AlreadyIssuer(issuer);
        // Une clé déclarée compromise ne peut jamais être réhabilitée.
        if (compromisedSince[issuer] != 0) revert KeyCompromised(issuer);
        institutionOf[issuer] = institutionId;
        emit IssuerAdded(issuer, institutionId);
    }

    /// @notice Retrait normal d'une clé : les diplômes déjà émis restent valides.
    function removeIssuer(address issuer) public onlyOwner {
        uint256 institutionId = institutionOf[issuer];
        if (institutionId == 0) revert NotIssuer(issuer);
        delete institutionOf[issuer];
        emit IssuerRemoved(issuer, institutionId);
    }

    /**
     * @notice Clé volée : retire l'émetteur et invalide tout ce qu'il a émis depuis `since`.
     * @param since horodatage estimé du vol (non nul, pas dans le futur).
     */
    function reportCompromised(address issuer, uint64 since) external onlyOwner {
        if (issuer == address(0)) revert ZeroAddress();
        if (since == 0 || since > block.timestamp) revert InvalidDate();
        if (institutionOf[issuer] != 0) removeIssuer(issuer);
        compromisedSince[issuer] = since;
        emit IssuerCompromised(issuer, since);
    }

    /// @notice Arrêt d'urgence : bloque les émissions, pas les vérifications ni les révocations.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @dev Sans administrateur, plus aucune rotation de clé ne serait possible.
    function renounceOwnership() public view override onlyOwner {
        revert RenounceDisabled();
    }

    // ---------------------------------------------------------------- Émission

    function issueDiploma(address student, bytes32 diplomaHash, string calldata metadataURI)
        external
        whenNotPaused
        returns (uint256 id)
    {
        return _issue(msg.sender, student, diplomaHash, metadataURI);
    }

    /// @notice Émission d'une promotion (au plus MAX_BATCH). Tout ou rien.
    function issueBatch(Issuance[] calldata items) external whenNotPaused returns (uint256 firstId) {
        uint256 length = items.length;
        if (length == 0 || length > MAX_BATCH) revert BadBatchSize(length);
        firstId = diplomaCount + 1;
        for (uint256 i; i < length; ++i) {
            Issuance calldata item = items[i];
            _issue(msg.sender, item.student, item.diplomaHash, item.metadataURI);
        }
    }

    /**
     * @notice Méta-transaction : l'institution signe hors chaîne (EIP-712),
     *         un relayeur quelconque paie le gas.
     */
    function issueDiplomaBySig(
        address student,
        bytes32 diplomaHash,
        string calldata metadataURI,
        uint256 deadline,
        address issuer,
        bytes calldata signature
    ) external whenNotPaused returns (uint256 id) {
        if (block.timestamp > deadline) revert SignatureExpired();
        bytes32 structHash = keccak256(
            abi.encode(
                ISSUE_TYPEHASH,
                student,
                diplomaHash,
                keccak256(bytes(metadataURI)),
                nonces[issuer],
                deadline
            )
        );
        // Une signature invalide ou rejouée donne une autre adresse.
        if (ECDSA.recover(_hashTypedDataV4(structHash), signature) != issuer) {
            revert NotIssuer(issuer);
        }
        ++nonces[issuer];
        return _issue(issuer, student, diplomaHash, metadataURI);
    }

    function _issue(address issuer, address student, bytes32 diplomaHash, string calldata metadataURI)
        private
        returns (uint256 id)
    {
        // Checks
        uint256 institutionId = institutionOf[issuer];
        if (institutionId == 0) revert NotIssuer(issuer);
        if (student == address(0)) revert ZeroAddress();
        if (diplomaHash == bytes32(0)) revert EmptyHash();
        if (bytes(metadataURI).length > MAX_URI_LENGTH) revert InvalidURI();

        uint256 existing = idOfHash[diplomaHash];
        if (existing != 0 && !_canBeReissued(existing)) revert HashAlreadyIssued(existing);

        // Effects
        id = ++diplomaCount;
        _diplomas[id] = Diploma({
            hash: diplomaHash,
            student: student,
            issuedAt: uint64(block.timestamp),
            reason: Reason.None,
            issuer: issuer,
            revokedAt: 0,
            metadataURI: metadataURI
        });
        diplomaInstitution[id] = institutionId;
        idOfHash[diplomaHash] = id;
        _studentDiplomas[student].push(id);

        emit Issued(id, student, issuer, diplomaHash, metadataURI);
    }

    /// @dev Réémission permise après une erreur de saisie ou la compromission d'une clé.
    function _canBeReissued(uint256 id) private view returns (bool) {
        Status status = statusOf(id);
        return status == Status.Compromised
            || (status == Status.Revoked && _diplomas[id].reason == Reason.Error);
    }

    // ---------------------------------------------------------------- Révocation

    /**
     * @notice Révoque un diplôme. Autorisé : toute clé active de l'institution
     *         émettrice (donc aussi la nouvelle clé après rotation) ou l'administrateur.
     */
    function revokeDiploma(uint256 id, Reason reason) external {
        Diploma storage d = _diplomas[id];
        if (d.issuer == address(0)) revert UnknownDiploma(id);
        if (_revocationStands(id)) revert AlreadyRevoked(id);
        if (reason == Reason.None) revert ReasonRequired();
        if (institutionOf[msg.sender] != diplomaInstitution[id] && msg.sender != owner()) {
            revert NotAllowedToRevoke(msg.sender);
        }
        d.reason = reason;
        d.revokedAt = uint64(block.timestamp);
        revokedBy[id] = msg.sender;
        emit Revoked(id, msg.sender, reason);
    }

    // ---------------------------------------------------------------- Lecture

    function statusOf(uint256 id) public view returns (Status) {
        Diploma storage d = _diplomas[id];
        address issuer = d.issuer;
        if (issuer == address(0)) return Status.Unknown;
        if (_revocationStands(id)) return Status.Revoked;
        uint64 since = compromisedSince[issuer];
        if (since != 0 && d.issuedAt >= since) return Status.Compromised;
        return Status.Valid;
    }

    /// @dev Une révocation signée par une clé après son vol est ignorée.
    function _revocationStands(uint256 id) private view returns (bool) {
        uint64 revokedAt = _diplomas[id].revokedAt;
        if (revokedAt == 0) return false;
        uint64 since = compromisedSince[revokedBy[id]];
        return since == 0 || revokedAt < since;
    }

    /**
     * @notice Vérification publique et gratuite.
     * @return valid vrai seulement si l'empreinte correspond et que le statut est Valid.
     *         Si l'empreinte ne correspond pas, aucune information n'est retournée.
     */
    function verify(uint256 id, bytes32 diplomaHash)
        external
        view
        returns (bool valid, address issuer, uint64 issuedAt, Status status)
    {
        Diploma storage d = _diplomas[id];
        if (d.issuer == address(0) || d.hash != diplomaHash) {
            return (false, address(0), 0, Status.Unknown);
        }
        status = statusOf(id);
        return (status == Status.Valid, d.issuer, d.issuedAt, status);
    }

    function getDiploma(uint256 id) external view returns (Diploma memory) {
        if (_diplomas[id].issuer == address(0)) revert UnknownDiploma(id);
        return _diplomas[id];
    }

    function diplomasOf(address student) external view returns (uint256[] memory) {
        return _studentDiplomas[student];
    }
}
