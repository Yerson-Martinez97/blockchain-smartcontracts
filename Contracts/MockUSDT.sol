// SPDX-License-Identifier: MIT
// Licencia del contrato. MIT es permisiva y permite uso, modificación y distribución libre.
pragma solidity ^0.8.20;
// Indica la versión del compilador Solidity a usar. Aquí se requiere 0.8.20 o superior.

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
// Importa el contrato base ERC20 de OpenZeppelin, que implementa todas las funciones estándar de un token ERC20.

import "@openzeppelin/contracts/access/Ownable.sol";
// Importa el contrato Ownable de OpenZeppelin, que permite definir un "propietario" del contrato y usar el modificador `onlyOwner`.

contract MockUSDT is ERC20, Ownable {
// Define un nuevo contrato llamado MockUSDT que hereda de ERC20 (funciones del token) y Ownable (propietario y control de acceso).

    constructor(uint256 initialSupply) ERC20("MockUSDT", "USDT") Ownable(msg.sender) {
    // Constructor que se ejecuta al desplegar el contrato.
    // ERC20("MockUSDT", "USDT") inicializa el nombre del token y su símbolo.
    // Ownable(msg.sender) asigna la cuenta que despliega el contrato como propietario.

        _mint(msg.sender, initialSupply * 10 ** decimals());
        // Crea (mint) la cantidad inicial de tokens para el propietario.
        // `initialSupply * 10 ** decimals()` ajusta el valor según los decimales del token (6, como USDT).
    }

    function decimals() public pure override returns (uint8) {
    // Sobrescribe la función `decimals` del ERC20 para que el token tenga 6 decimales (como USDT real).
        return 6;
    }

    function mint(address to, uint256 amount) external onlyOwner {
    // Función pública para crear más tokens, solo ejecutable por el propietario del contrato gracias al modificador `onlyOwner`.
        _mint(to, amount);
        // Crea los tokens y los asigna a la dirección `to`.
    }
}
